export const transientReadStatus = status => [429, 502, 503, 504].includes(status);

function delay(milliseconds, signal) {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(signal.reason || new DOMException('Aborted', 'AbortError'));
        const done = () => { signal?.removeEventListener('abort', abort); resolve(); };
        const timer = setTimeout(done, milliseconds);
        const abort = () => { clearTimeout(timer); signal.removeEventListener('abort', abort); reject(signal.reason || new DOMException('Aborted', 'AbortError')); };
        signal?.addEventListener('abort', abort, {once:true});
    });
}

// Only call for idempotent reads. A 401/403 is never retried or bypassed.
export async function retryReadResponse(request, {attempts=3, signal, wait=delay}={}) {
    for (let attempt=0; attempt<attempts; attempt++) {
        if (signal?.aborted) throw signal.reason || new DOMException('Aborted', 'AbortError');
        const response=await request();
        if (!transientReadStatus(response.status) || attempt===attempts-1) return response;
        const seconds=Number(response.headers.get('Retry-After')) || 2;
        await wait(Math.min(10,Math.max(1,seconds))*1000, signal);
    }
}
