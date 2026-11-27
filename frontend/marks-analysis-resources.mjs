// Private, page-lifetime resources only: nothing is persisted to browser storage.
export class ResourcePool {
    constructor(load, concurrency = 3) {
        this.load = load;
        this.concurrency = concurrency;
        this.cache = new Map();
        this.queue = [];
        this.active = 0;
    }
    get(key) {
        if (this.cache.has(key)) return this.cache.get(key);
        const promise = new Promise((resolve, reject) => this.queue.push({key, resolve, reject}));
        this.cache.set(key, promise);
        this.drain();
        return promise;
    }
    drain() {
        while (this.active < this.concurrency && this.queue.length) {
            const job = this.queue.shift();
            this.active++;
            Promise.resolve().then(() => this.load(job.key)).then(job.resolve, error => {
                this.cache.delete(job.key); // Transient failures can be retried.
                job.reject(error);
            }).finally(() => { this.active--; this.drain(); });
        }
    }
}
