"""Bounded, tenant-scoped snapshots for conditional mobile downloads."""
from collections import OrderedDict
import hashlib
import json
import threading
import time
from fastapi.encoders import jsonable_encoder


class SnapshotCache:
    def __init__(self, ttl=60, max_bytes=64 * 1024 * 1024, clock=time.monotonic):
        self.ttl, self.max_bytes, self.clock = ttl, max_bytes, clock
        self.entries = OrderedDict()
        self.lock = threading.RLock()
        self.stripes = [threading.Lock() for _ in range(32)]

    def get(self, tenant, resource, load, force=False):
        key = (tenant, resource)
        with self.stripes[hash(key) % len(self.stripes)]:
            with self.lock:
                cached = self.entries.get(key)
                if cached and not force and self.clock() - cached[0] < self.ttl:
                    self.entries.move_to_end(key)
                    return cached[1], cached[2]
            payload = json.dumps(jsonable_encoder(load()), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
            tag = '"' + hashlib.sha256(tenant.encode() + b"\0" + resource.encode() + b"\0" + payload).hexdigest() + '"'
            with self.lock:
                self.entries.pop(key, None)
                if len(payload) <= self.max_bytes:
                    self.entries[key] = (self.clock(), payload, tag)
                    while len(self.entries) > 128 or sum(len(entry[1]) for entry in self.entries.values()) > self.max_bytes:
                        self.entries.popitem(last=False)
            return payload, tag

    def invalidate(self, tenant, resource):
        # Lock the same stripe as a loader so an in-flight snapshot cannot undo invalidation.
        key = (tenant, resource)
        with self.stripes[hash(key) % len(self.stripes)]:
            with self.lock:
                self.entries.pop(key, None)


snapshots = SnapshotCache()


def matches_etag(header, tag):
    return any(value.strip().removeprefix("W/") in ("*", tag) for value in (header or "").split(","))
