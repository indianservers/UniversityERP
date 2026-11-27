package app.bestschool.sms

import android.content.Context
import okhttp3.*
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

class Api(context: Context) {
    private val appContext = context.applicationContext
    private val cache = MobileCache(context.applicationContext)
    private val syncLock = Any()
    @Volatile private var legacySync = false
    private val background = java.util.concurrent.Executors.newSingleThreadScheduledExecutor()
    private val queued = java.util.concurrent.atomic.AtomicBoolean(false)
    private var timer: java.util.concurrent.ScheduledFuture<*>? = null
    @Volatile var cacheIdentity = ""
        private set
    @Volatile var lastSyncError = ""
        private set
    @Volatile var onCacheUpdated: (() -> Unit)? = null
    @Volatile var onSessionExpired: (() -> Unit)? = null
    val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)
    val base: String get() = prefs.getString("server", AppSettings.DEFAULT_SERVER)!!
    var schoolScope = ""
    var schoolBrand = SchoolBrand.from(JSONObject())
    val draftScope: String get() = base + "/" + schoolScope
    // Session cookies stay in memory; changing server or logging out destroys them.
    private val cookies = mutableListOf<Cookie>()
    val client = OkHttpClient.Builder().followRedirects(false).cookieJar(object : CookieJar {
        override fun saveFromResponse(url: HttpUrl, values: List<Cookie>) { synchronized(cookies) { cookies.removeAll { old -> values.any { it.name == old.name } }; cookies.addAll(values) } }
        override fun loadForRequest(url: HttpUrl): List<Cookie> = synchronized(cookies) { cookies.filter { it.matches(url) && it.expiresAt > System.currentTimeMillis() } }
    }).build()
    fun bridgeSessionCookie(): String = client.cookieJar.loadForRequest(
        (base + "/api/sms-bridge/ws/mobile").toHttpUrl()
    ).firstOrNull { it.name == "erp_token" }?.let { "${it.name}=${it.value}" }.orEmpty()
    fun clear() {
        InstitutionMessaging.sessionScope = ""
        appContext.stopService(android.content.Intent(appContext,SmsBridgeService::class.java))
        DeviceMessageStore(appContext).use { it.suspendInstitution() }
        cacheIdentity = ""; legacySync = false; timer?.cancel(false); timer = null
        synchronized(cookies) { cookies.clear() }
    }
    fun close() { clear(); onCacheUpdated = null; onSessionExpired = null; background.shutdownNow() }
    val autoRefresh get() = prefs.getBoolean("auto_refresh", true)
    fun setAutoRefresh(enabled: Boolean) {
        prefs.edit().putBoolean("auto_refresh",enabled).apply()
        if (enabled) requestSync()
    }
    fun startCache(account: String) {
        require(schoolScope.isNotBlank() && account.isNotBlank()) { "Sign in to a school before opening downloaded data" }
        cacheIdentity = CachePolicy.scope(base,schoolScope,account); InstitutionMessaging.sessionScope = cacheIdentity; lastSyncError = ""
        timer?.cancel(false)
        timer = background.scheduleWithFixedDelay({ if (autoRefresh) syncQuietly() }, 30, 30, java.util.concurrent.TimeUnit.SECONDS)
    }
    fun cached(resource: String): JSONObject? {
        val scope = cacheIdentity
        return if (scope.isBlank()) null else cache.read(scope,resource)?.payload
    }
    fun lastCacheCheck(): Long = if (cacheIdentity.isBlank()) 0 else cache.lastChecked(cacheIdentity)
    fun refreshInBackground() { requestSync() }
    private fun requestSync() {
        if (cacheIdentity.isBlank() || !autoRefresh || !queued.compareAndSet(false,true)) return
        background.execute { try { syncQuietly() } finally { queued.set(false) } }
    }
    private fun syncQuietly() {
        if (cacheIdentity.isBlank()) return
        runCatching { syncNow(false) }
    }
    @Synchronized fun syncNow(force: Boolean = true): JSONObject {
        val scope = cacheIdentity
        check(scope.isNotBlank()) { "Sign in before refreshing" }
        if (!force && !CachePolicy.due(cache.lastChecked(scope),System.currentTimeMillis())) return JSONObject().put("changed",0)
        try {
            if (force) cache.invalidateLive(scope)
            var changes = 0
            for (resource in CachePolicy.resources) { if(legacySync)break; if (syncResource(resource,scope,force)) changes++ }
            if (cacheIdentity == scope) { lastSyncError = ""; onCacheUpdated?.invoke() }
            return JSONObject().put("changed",changes)
        } catch (e: Exception) {
            if (scope == cacheIdentity) {
                lastSyncError = e.message ?: "Sync delayed; downloaded data is available"
                if (lastSyncError.contains("HTTP 401") || lastSyncError.contains("HTTP 403")) {
                    clear(); onSessionExpired?.invoke()
                } else onCacheUpdated?.invoke()
            }
            throw e
        }
    }
    private fun syncResource(resource: String, scope: String, force: Boolean): Boolean = synchronized(syncLock) {
        check(scope == cacheIdentity && scope.isNotBlank()) { "School session changed; refresh cancelled" }
        val entry = cache.read(scope,resource)
        if (!force && entry != null && !CachePolicy.due(entry.checked,System.currentTimeMillis())) return@synchronized false
        val request = Request.Builder().url(base + "/api/mobile/sms/sync/" + resource)
        if (entry != null && entry.etag.isNotBlank()) request.header("If-None-Match",entry.etag)
        if (force) request.header("Cache-Control","no-cache")
        client.newCall(request.build()).execute().use { response ->
            check(scope == cacheIdentity) { "School session changed; refresh cancelled" }
            if (response.code == 304 && entry != null) {
                cache.checked(scope,resource,System.currentTimeMillis()); return@synchronized false
            }
            // Older production servers expose the original routes before sync is deployed.
            val payload = if(response.code == 404) {
                legacySync = true
                val legacy=when(resource){"bootstrap"->"/mobile/sms/bootstrap";"groups"->"/mobile/sms/groups";"profile"->"/admin/school-profile";"students"->"/mobile/sms/recipients";else->error("Unsupported download")}
                val fallback=Request.Builder().url(base+"/api"+legacy)
                if(resource=="students")fallback.post(JSONObject().toString().toRequestBody("application/json".toMediaType()))
                client.newCall(fallback.build()).execute().use{decodeResponse(it.body?.string().orEmpty(),it.code)}
            } else decodeResponse(response.body?.string().orEmpty(),response.code)
            check(scope == cacheIdentity) { "School session changed; download cancelled" }
            cache.write(scope,resource,payload,if(response.code==404)""else response.header("ETag").orEmpty(),System.currentTimeMillis())
            return@synchronized true
        }
    }
    private fun cachedResource(resource: String): JSONObject {
        val scope = cacheIdentity
        val entry = cache.read(scope,resource)
        check(scope.isNotBlank() && scope == cacheIdentity) { "School session changed; download cancelled" }
        if (entry != null) {
            if (autoRefresh && CachePolicy.due(entry.checked,System.currentTimeMillis())) requestSync()
            return entry.payload
        }
        syncResource(resource,scope,false)
        return cache.read(scope,resource)?.payload ?: error("Download unavailable")
    }
    fun call(path: String, body: JSONObject? = null, method: String = if (body == null) "GET" else "POST"): JSONObject {
        if (cacheIdentity.isNotBlank()) {
            val resource = if (method == "GET") when(path) {
                "/mobile/sms/bootstrap" -> "bootstrap"
                "/mobile/sms/groups" -> "groups"
                "/admin/school-profile" -> "profile"
                else -> null
            } else null
            if (resource != null) return cachedResource(resource)
            if (!legacySync && method == "POST" && path == "/mobile/sms/recipients" && CachePolicy.supportsRoster(body ?: JSONObject())) {
                val scope = cacheIdentity
                cachedResource("students")
                check(scope == cacheIdentity) { "School session changed; contacts cancelled" }
                return cache.roster(scope,body ?: JSONObject())
            }
        }
        val liveScope = cacheIdentity
        val liveKey = "live:$path"
        val live = if (method == "GET" && liveScope.isNotBlank() && path in setOf("/mobile/sms/dashboard", "/sms-bridge/overview?limit=1")) cache.read(liveScope,liveKey) else null
        if (live != null && (!autoRefresh || System.currentTimeMillis() - live.checked in 0 until 60_000L)) return live.payload
        val request = Request.Builder().url(base + "/api" + path)
        if (method != "GET") request.method(method, (body ?: JSONObject()).toString().toRequestBody("application/json".toMediaType()))
        val transport = if (path == "/mega-communication/queue/process") client.newBuilder().readTimeout(180, java.util.concurrent.TimeUnit.SECONDS).build() else client
        transport.newCall(request.build()).execute().use { response ->
            val result = decodeResponse(response.body?.string().orEmpty(), response.code)
            if (method == "GET" && liveScope.isNotBlank() && liveScope == cacheIdentity && path in setOf("/mobile/sms/dashboard", "/sms-bridge/overview?limit=1")) cache.write(liveScope,liveKey,result,"",System.currentTimeMillis())
            if (method == "PATCH" && path.startsWith("/mobile/sms/students/")) {
                val scope = cacheIdentity
                if (scope.isNotBlank()) background.execute {
                    try { syncResource("students",scope,true); onCacheUpdated?.invoke() }
                    catch (e: Exception) { lastSyncError = e.message.orEmpty() }
                }
            }
            return result
        }
    }
    companion object {
        fun decodeResponse(raw: String, code: Int): JSONObject {
            if (code == 204 && raw.isBlank()) return JSONObject().put("status", "success")
            val result = runCatching { JSONObject(raw) }.getOrElse {
                throw IllegalStateException(if (code in 200..299) "The server returned an unreadable response. Check the server address in Settings and try again." else "HTTP $code: The server is temporarily unavailable. Your draft remains saved; try again shortly.")
            }
            check(code in 200..299) { "HTTP $code: " + (result.opt("detail")?.toString() ?: "Request failed") }
            return result
        }
        fun validateServer(value: String): String {
            val address = value.trim().trimEnd('/')
            val url = (if ("://" in address) address else "https://$address").toHttpUrl()
            require(url.username.isEmpty() && url.password.isEmpty() && url.encodedPath == "/" && url.query == null && url.fragment == null) {
                "Enter an HTTP or HTTPS server address without a path, query, or credentials."
            }
            return url.toString().trimEnd('/')
        }
    }
}
