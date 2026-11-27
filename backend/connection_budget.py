"""Lazy, bounded MySQL connections. No sockets are opened at import or registration.

The budget is per backend process. ERP_DB_CONNECTION_BUDGET is divided by
ERP_BACKEND_PROCESSES; all processes on the server must use the same values.
Idle sockets count against the budget and are evicted across tenants on demand.
"""
import os
import threading
import time
from collections import defaultdict

import mysql.connector


class ConnectionLimit(RuntimeError):
    pass


class Lease:
    def __init__(self, manager, key, connection):
        self.manager, self.key, self.connection = manager, key, connection
        self.closed = False

    def __getattr__(self, name):
        return getattr(self.connection, name)

    def close(self):
        if not self.closed:
            self.closed = True
            self.manager.release(self.key, self.connection)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


class LazyConnections:
    def __init__(self, budget=None, per_tenant=None, idle_seconds=None, connector=None):
        workers = max(1, int(os.getenv('ERP_BACKEND_PROCESSES', '1')))
        self.budget = budget or max(1, int(os.getenv('ERP_DB_CONNECTION_BUDGET', '120')) // workers)
        self.per_tenant = per_tenant or max(1, int(os.getenv('ERP_TENANT_CONNECTIONS', '4')))
        self.idle_seconds = idle_seconds if idle_seconds is not None else float(os.getenv('ERP_DB_IDLE_SECONDS', '60'))
        self.connector = connector or mysql.connector.connect
        self.condition = threading.Condition()
        self.idle = defaultdict(list)
        self.active = defaultdict(int)
        self.total = 0
        self.company_reserve = min(16, max(1, self.budget // 8)) if self.budget > 1 else 0

    def _close(self, conn):
        try:
            conn.close()
        except Exception:
            pass
        self.total -= 1

    def _prune(self):
        now = time.monotonic()
        for key in list(self.idle):
            kept = []
            for at, conn in self.idle[key]:
                if now - at >= self.idle_seconds:
                    self._close(conn)
                else:
                    kept.append((at, conn))
            if kept:
                self.idle[key] = kept
            else:
                del self.idle[key]

    def acquire(self, config, tenant, timeout=None):
        # Credentials are part of the key, so rotating them never reuses an old socket.
        key = (tenant, tuple(sorted(config.items())))
        deadline = time.monotonic() + (timeout if timeout is not None else float(os.getenv('ERP_DB_WAIT_SECONDS', '2')))
        limit = min(self.budget, 16 if tenant == '__company__' else self.per_tenant)
        with self.condition:
            while True:
                self._prune()
                tenant_active = sum(v for k, v in self.active.items() if k[0] == tenant)
                active_school = sum(v for k, v in self.active.items() if k[0] != '__company__')
                allowed = tenant == '__company__' or active_school < self.budget - self.company_reserve
                if tenant_active < limit and allowed:
                    if self.idle.get(key):
                        _, conn = self.idle[key].pop()
                        if not self.idle[key]:
                            del self.idle[key]
                        self.active[key] += 1
                        break
                    if self.total >= self.budget:
                        candidates = [(items[0][0], k) for k, items in self.idle.items() if items]
                        if candidates:
                            _, victim = min(candidates)
                            _, old = self.idle[victim].pop(0)
                            self._close(old)
                            if not self.idle[victim]:
                                del self.idle[victim]
                    active_school = sum(v for k, v in self.active.items() if k[0] != '__company__')
                    allowed = tenant == '__company__' or active_school < self.budget - self.company_reserve
                    if self.total < self.budget and allowed:
                        self.total += 1
                        self.active[key] += 1
                        conn = None
                        break
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise ConnectionLimit('Database capacity reached; retry later')
                self.condition.wait(min(remaining, 0.1))
        try:
            if conn is None:
                conn = self.connector(**config, connection_timeout=5)
            elif not conn.is_connected():
                conn.reconnect(attempts=1, delay=0)
            return Lease(self, key, conn)
        except Exception:
            with self.condition:
                if conn:
                    self._close(conn)
                else:
                    self.total -= 1
                self.active[key] -= 1
                if not self.active[key]:
                    del self.active[key]
                self.condition.notify_all()
            raise

    def release(self, key, conn):
        healthy = True
        try:
            conn.rollback()
            conn.reset_session()
        except Exception:
            healthy = False
        with self.condition:
            self.active[key] -= 1
            if not self.active[key]:
                del self.active[key]
            if healthy:
                self.idle[key].append((time.monotonic(), conn))
            else:
                self._close(conn)
            self._prune()
            self.condition.notify_all()

    def clear(self):
        with self.condition:
            for items in self.idle.values():
                for _, conn in items:
                    self._close(conn)
            self.idle.clear()

    def snapshot(self):
        with self.condition:
            self._prune()
            return dict(budget=self.budget, open=self.total, active=sum(self.active.values()),
                        idle=sum(len(x) for x in self.idle.values()), tenants=len({k[0] for k in self.active}))


connections = LazyConnections()
