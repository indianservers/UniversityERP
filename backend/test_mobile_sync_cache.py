import unittest
from unittest.mock import Mock
from mobile_sync_cache import SnapshotCache, matches_etag


class SnapshotTests(unittest.TestCase):
    def test_unchanged_checks_reuse_snapshot_without_loading_database(self):
        now = [10]
        cache = SnapshotCache(clock=lambda: now[0])
        load = Mock(return_value={"data": [{"Stud_ID": "one"}]})
        first = cache.get("school-a", "students", load)
        self.assertEqual(first, cache.get("school-a", "students", load))
        load.assert_called_once()
        now[0] += 61
        self.assertEqual(first, cache.get("school-a", "students", load))
        self.assertEqual(load.call_count, 2)

    def test_forced_check_detects_edits_and_removals_immediately(self):
        cache = SnapshotCache()
        load = Mock(side_effect=[{"data": [{"Stud_ID": "one"}]}, {"data": []}])
        first = cache.get("a", "students", load)
        updated = cache.get("a", "students", load, force=True)
        self.assertNotEqual(first[1], updated[1])
        self.assertEqual(updated[0], b'{"data":[]}')

    def test_schools_and_resources_are_isolated(self):
        cache = SnapshotCache()
        a = cache.get("school-a", "profile", lambda: {"name": "A"})
        b = cache.get("school-b", "profile", lambda: {"name": "B"})
        self.assertNotEqual(a, b)
        self.assertEqual(a, cache.get("school-a", "profile", lambda: self.fail("Unexpected reload")))
        c = cache.get("school-a", "groups", lambda: {"name": "A"})
        self.assertNotEqual(a[1], c[1])

    def test_failed_refresh_keeps_last_good_snapshot(self):
        cache = SnapshotCache()
        first = cache.get("a", "profile", lambda: {"logo": "good"})
        with self.assertRaises(RuntimeError):
            cache.get("a", "profile", Mock(side_effect=RuntimeError("offline")), force=True)
        self.assertEqual(first, cache.get("a", "profile", lambda: self.fail("Unexpected reload")))

    def test_memory_is_bounded(self):
        cache = SnapshotCache(max_bytes=30)
        for i in range(100):
            cache.get(str(i), "groups", lambda: {"data": "0123456789"})
        self.assertLessEqual(sum(len(e[1]) for e in cache.entries.values()), 30)

    def test_invalidation_refreshes_contacts(self):
        cache = SnapshotCache()
        first = cache.get("a", "students", lambda: {"mobile": "old"})
        cache.invalidate("a", "students")
        self.assertNotEqual(first, cache.get("a", "students", lambda: {"mobile": "new"}))

    def test_weak_and_multiple_conditional_etags(self):
        self.assertTrue(matches_etag('"old", W/"current"', '"current"'))
        self.assertFalse(matches_etag('"old"', '"current"'))
        self.assertTrue(matches_etag('*', '"current"'))


if __name__ == "__main__":
    unittest.main()
