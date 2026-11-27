import { apiClient } from "./common/common.js";
import { payload } from "./faculty-profile-model.mjs";
export async function readFaculty(id) {
  return (await apiClient.get(`/faculty-hrm/manage/${encodeURIComponent(id)}`))
    .profile;
}
export async function readFacultyDocuments(id) {
  return (await apiClient.get(`/faculty-hrm/documents?faculty_id=${encodeURIComponent(id)}`)).documents;
}
export async function saveFaculty(profile, existing) {
  const data = payload(profile);
  data.expected_revision = profile._revision;
  delete data._revision;
  return existing
    ? apiClient.put(
        `/faculty-hrm/manage/${encodeURIComponent(data.faculty_id)}`,
        data,
      )
    : apiClient.post("/faculty-hrm/manage", data);
}
export async function uploadAcademicFile(
  id,
  file,
  title,
  kind = "Certificate",
) {
  const form = new FormData();
  form.set("faculty_id", id);
  form.set("document_type", kind);
  form.set("title", String(title || file.name).slice(0, 200));
  form.set("file", file);
  return apiClient.postForm("/faculty-hrm/documents/upload", form);
}
const dbPromise = new Promise((resolve, reject) => {
  const req = indexedDB.open("faculty-academic-drafts", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("drafts");
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
export async function draftStore(action, key, value) {
  const db = await dbPromise;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
        "drafts",
        action === "get" ? "readonly" : "readwrite",
      ),
      store = tx.objectStore("drafts");
    const req =
      action === "get"
        ? store.get(key)
        : action === "put"
          ? store.put(value, key)
          : store.delete(key);
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
  });
}
