package app.bestschool.sms

import android.Manifest
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.net.Uri
import android.os.*
import android.provider.Settings
import android.telephony.SubscriptionManager
import android.view.Gravity
import android.widget.*
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import java.io.File
import java.util.concurrent.Executors

/** Device SMS/MMS is usable without an institution login and has no ERP/API dependency. */
class DeviceMessagesActivity:ComponentActivity() {
    private val io=Executors.newSingleThreadExecutor();private val handler=Handler(Looper.getMainLooper())
    private val ui by lazy { ReferenceUi(this) };private val prefs by lazy {getSharedPreferences("device_message_drafts",0)}
    private val inboxPreferences by lazy { DeviceInbox(this) }
    private val events by lazy {getSharedPreferences("device_queue_events",0)}
    private val queueListener=android.content.SharedPreferences.OnSharedPreferenceChangeListener{_,_->if(resumed&&queuePage){handler.removeCallbacks(refresh);handler.postDelayed(refresh,250)}}
    private var locked=false;private var privateContent:android.view.View?=null;private var lockOverlay:android.view.View?=null
    private val privacy by lazy {PrivacyGate(this,getSharedPreferences("settings",0)){value->locked=value;privateContent?.visibility=if(value)android.view.View.INVISIBLE else android.view.View.VISIBLE;lockOverlay?.visibility=if(value)android.view.View.VISIBLE else android.view.View.GONE}}
    private lateinit var page:LinearLayout;private lateinit var footer:LinearLayout
    private var thread=0L;private var address="";private var text="";private var attachment="";private var mime="";private var query="";private var generation=0;private var resumed=false;private var observing=false;private var queuePage=false;private var editor=false
    private var cached=listOf<DeviceMessage>();private var threadLimit=100;private var messageLimit=100;private var searchVersion=0;private var queueOffset=0
    private var inboxView = InboxView.INBOX
    private var inboxSearch: Runnable? = null
    private var redrawInbox: (() -> Unit)? = null
    private var conversationQuery = ""
    private val observer=object:ContentObserver(handler){override fun onChange(self:Boolean){handler.removeCallbacks(refresh);handler.postDelayed(refresh,300)}}
    private val refresh=Runnable{if(resumed&&!editor){redrawInbox?.invoke() ?: render()}}
    override fun onCreate(state:Bundle?){super.onCreate(state);DeviceMessageStore(this).use{it.recover()};accept(intent);onBackPressedDispatcher.addCallback(this,object:OnBackPressedCallback(true){override fun handleOnBackPressed(){if(editor||thread!=0L||queuePage){editor=false;thread=0;queuePage=false;render()}else finish()}})}
    override fun onNewIntent(intent:Intent){super.onNewIntent(intent);setIntent(intent);accept(intent);render()}
    private fun accept(intent:Intent){thread=intent.getLongExtra("thread",0);queuePage=intent.getBooleanExtra("queue",false);conversationQuery=""
        if(intent.action==Intent.ACTION_SENDTO){val raw=intent.data?.schemeSpecificPart.orEmpty();address=Uri.decode(raw.substringBefore('?'));text=intent.getStringExtra("sms_body")?:intent.getStringExtra(Intent.EXTRA_TEXT)?:Uri.parse("https://local.invalid/?"+raw.substringAfter('?',"")).getQueryParameter("body").orEmpty();editor=true}
    }
    override fun onResume(){super.onResume();resumed=true;events.registerOnSharedPreferenceChangeListener(queueListener)
        if(DefaultSmsAccess.allowed(this)){if(!observing){contentResolver.registerContentObserver(android.provider.Telephony.Sms.CONTENT_URI,true,observer);contentResolver.registerContentObserver(android.provider.Telephony.Mms.CONTENT_URI,true,observer);observing=true}}
        else {if(observing){contentResolver.unregisterContentObserver(observer);observing=false};stopService(Intent(this,DeviceSendService::class.java));DeviceMessageStore(this).use{it.suspend()}}
        render();privacy.resumed(true)
    }
    override fun onPause(){privacy.stopped();resumed=false;events.unregisterOnSharedPreferenceChangeListener(queueListener);handler.removeCallbacks(refresh);inboxSearch?.let(handler::removeCallbacks);super.onPause()}
    override fun onDestroy(){if(observing)contentResolver.unregisterContentObserver(observer);handler.removeCallbacksAndMessages(null);io.shutdown();super.onDestroy()}
    private fun shell(title:String){generation++;redrawInbox=null;inboxSearch?.let(handler::removeCallbacks);inboxSearch=null;val root=ui.column().apply{setBackgroundColor(ReferenceUi.BG);setPadding(ui.d(14),ui.d(12),ui.d(14),ui.d(10))}
        val top=ui.row();ui.text(top,title,23f,true).layoutParams=LinearLayout.LayoutParams(0,-2,1f);val erp=ui.column();ui.button(erp,"ERP",false){startActivity(Intent(this,MainActivity::class.java))};top.addView(erp);root.addView(top)
        val scroll=ScrollView(this);page=ui.column();scroll.addView(page);root.addView(scroll,LinearLayout.LayoutParams(-1,0,1f));footer=ui.column();root.addView(footer)
        val frame=FrameLayout(this);frame.addView(root);privateContent=root
        val overlay=ui.column().apply{gravity=Gravity.CENTER;setBackgroundColor(ReferenceUi.BG);setPadding(ui.d(25),ui.d(25),ui.d(25),ui.d(25));visibility=if(locked)android.view.View.VISIBLE else android.view.View.GONE}
        ui.text(overlay,"Device messages are locked",22f,true);ui.button(overlay,"Unlock securely"){privacy.unlock()};frame.addView(overlay,FrameLayout.LayoutParams(-1,-1));lockOverlay=overlay;root.visibility=if(locked)android.view.View.INVISIBLE else android.view.View.VISIBLE;setContentView(frame);privacy.protect()
        root.setOnApplyWindowInsetsListener{_,insets->if(Build.VERSION.SDK_INT>=30){val bars=insets.getInsets(android.view.WindowInsets.Type.systemBars() or android.view.WindowInsets.Type.ime());root.setPadding(ui.d(14),bars.top+ui.d(8),ui.d(14),bars.bottom+ui.d(8))}else root.setPadding(ui.d(14),insets.systemWindowInsetTop+ui.d(8),ui.d(14),insets.systemWindowInsetBottom+ui.d(8));insets}
    }
    private fun render(){
        shell(if(queuePage)"SIM sending queue"else if(editor)"New message"else if(thread!=0L)"Conversation"else"Device messages")
        if(!DefaultSmsAccess.allowed(this)){setup();return}
        if(queuePage){queue();return}
        if(editor){compose();return}
        if(thread==0L){inbox();return}
        val version=generation;ui.text(page,"Loading local conversation…",13f,false,ReferenceUi.MUTED)
        val currentThread = thread
        val filter = conversationQuery
        val limit = messageLimit
        io.execute {
            val result = runCatching {
                DeviceSmsProvider.messages(this, currentThread, limit + 1) { it.body.contains(filter, true) }
            }
            runOnUiThread {
                if (!isDestroyed && version == generation) {
                    page.removeAllViews()
                    result.onSuccess { cached = it; conversation() }.onFailure {
                        ui.text(page, "Messaging access changed. Select BestSchool as default and retry.")
                        ui.button(page, "Retry") { render() }
                    }
                }
            }
        }
    }
    private fun setup(){
        ui.text(page,"SMS & MMS on this institution phone",21f,true);ui.text(page,"Becoming the default SMS app lets BestSchool receive, store, display and reply to this phone's SMS and MMS. Existing messages stay in Android's messaging storage. Device conversations and OTPs are not uploaded to the ERP server.",14f,false,ReferenceUi.MUTED)
        ui.text(page,"Device SMS setup is optional. You can continue using ERP and WhatsApp with your current SMS app. Manage your selection in Android Settings → Apps → Default apps → SMS app.",13f,false,ReferenceUi.MUTED)
        ui.button(page,"Continue to ERP",false){startActivity(Intent(this,MainActivity::class.java))}
        ui.button(page,"Messaging privacy & data use",false){AppDialog.Builder(this).setTitle("Messaging privacy")
            .setMessage("BestSchool does not upload device inbox messages, unrelated conversations, OTPs, personal replies or local MMS attachments to ERP. Android/system backups and carrier transport are separate. Only institution campaign recipients, message text, student references, operation IDs and sending/delivery receipts are sent to the school's configured HTTPS ERP server after staff authorization. The ERP account and downloaded school records are separate from the device inbox. Phone-state access is optional for active SIM selection; no call logs are accessed. Android credential-encrypted storage and the device screen lock protect local data; app backups are disabled. You control message deletion and can change the default SMS app in Android settings.")
            .setPositiveButton("Close",null).setNeutralButton("Service privacy policy"){_,_->startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("https://bestschool.app/privacy-policy.html")))}.show()}
        if(!DefaultSmsAccess.supported(this)){ui.text(page,"SIM messaging is unavailable on this device.");return}
        ui.button(page,"Review SMS access") {
            SmsAccessDisclosure.show(this) {
                if (DefaultSmsAccess.held(this)) requestDeviceSmsPermissions()
                else runCatching { DefaultSmsAccess.request(this,701) }.onFailure { error(it.message.orEmpty()) }
            }
        }
        ui.button(page,"Android app settings",false){startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:$packageName")))}
    }
    @Deprecated("Activity result callback") override fun onActivityResult(code:Int,result:Int,data:Intent?){super.onActivityResult(code,result,data)
        if(privacy.result(code,result))return
        if(code==701){
            if (!DefaultSmsAccess.held(this)) render()
            else if (DefaultSmsAccess.allowed(this)) notifications()
            else SmsAccessDisclosure.show(this) { requestDeviceSmsPermissions() }
        }
        if(code==703&&result==Activity.RESULT_OK){data?.data?.let{uri->
            val kind=contentResolver.getType(uri).orEmpty();if(!(kind.startsWith("image/")||kind.startsWith("audio/")||kind.startsWith("video/"))){error("Choose an image, audio or video MMS attachment");return}
            runCatching{val bytes=contentResolver.openInputStream(uri)!!.use{input->val output=java.io.ByteArrayOutputStream();val buffer=ByteArray(8192);var count=input.read(buffer);while(count>=0&&output.size()<=2*1024*1024){output.write(buffer,0,count);count=input.read(buffer)};output.toByteArray()};require(bytes.size<=2*1024*1024){"Choose an attachment under 2 MB; your carrier may require a smaller file."};val f=File(filesDir,"device-mms/attachment-"+java.util.UUID.randomUUID()).apply{parentFile!!.mkdirs();writeBytes(bytes)};attachment=f.absolutePath;mime=kind;saveDraft();render()}.onFailure{error(it.message.orEmpty())}
        }}
    }
    @Deprecated("Permission result callback") override fun onRequestPermissionsResult(code:Int,permissions:Array<String>,results:IntArray){super.onRequestPermissionsResult(code,permissions,results)
        if(code==702){if(DefaultSmsAccess.allowed(this))notifications()else{render();error("SMS permissions were not granted. Retry or allow them in Android app settings; no message was sent.")}}
        else if(code==704){if(DefaultSmsAccess.held(this)&&checkSelfPermission(Manifest.permission.READ_PHONE_STATE)==PackageManager.PERMISSION_GRANTED)simPicker()else error("SIM details permission denied. Android's default SMS SIM will be used.")}
        else render()
    }
    private fun notifications(){if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS),705)else render()}
    private fun requestDeviceSmsPermissions() {
        if (!DefaultSmsAccess.held(this) || !SmsAccessDisclosure.granted(this)) { render(); return }
        val missing = DefaultSmsAccess.permissions.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (missing.isEmpty()) notifications() else requestPermissions(missing.toTypedArray(), 702)
    }
    private fun inbox(){
        val search=ui.input(page,"Search device messages",query)
        search.setSelection(search.text.length)
        val grouping = Switch(this).apply {
            text = "Group by sender"
            setTextColor(ReferenceUi.INK)
            minHeight = ui.d(48)
            isChecked = inboxPreferences.groupBySender
        }
        page.addView(grouping)
        val filterScroll = HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false }
        val filters = ui.row()
        filterScroll.addView(filters)
        page.addView(filterScroll)
        val selected = linkedMapOf<Long, DeviceMessage>()
        val selectionBar = ui.column()
        page.addView(selectionBar)
        val list=ui.column();page.addView(list)
        var selecting = false
        fun drawSelection() {
            selectionBar.removeAllViews()
            val label = if (!selecting) "Select conversations" else "Done selecting · ${selected.size}"
            ui.button(selectionBar, label, false) {
                selecting = !selecting
                selected.clear()
                drawSelection()
                redrawInbox?.invoke()
            }
            if (selected.isEmpty()) return
            ui.button(selectionBar, "Mark selected as read", false) {
                val ids = selected.keys.toList()
                io.execute {
                    val result = runCatching {
                        val notifications = getSystemService(NotificationManager::class.java)
                        ids.forEach { id ->
                            DeviceSmsProvider.read(this, id)
                            notifications.cancel(id.toInt())
                        }
                    }
                    runOnUiThread {
                        if (!isDestroyed && redrawInbox != null) {
                            result.onFailure { error("Some conversations could not be marked as read.") }
                            redrawInbox?.invoke()
                        }
                    }
                }
            }
            val restore = inboxView == InboxView.ARCHIVED
            ui.button(selectionBar, if (restore) "Move selected to inbox" else "Archive selected", false) {
                selected.values.forEach { inboxPreferences.setArchived(it, !restore) }
                selected.clear()
                selecting = false
                drawSelection()
                redrawInbox?.invoke()
            }
        }
        fun draw(){
            val expected=++searchVersion;val version=generation;val searchText=query
            val view = inboxView
            val limit = threadLimit
            val grouped = grouping.isChecked && view !in setOf(InboxView.CODES, InboxView.PAYMENTS, InboxView.STARRED)
            if (!grouped) {
                selecting = false
                selected.clear()
            }
            if (grouped) drawSelection() else selectionBar.removeAllViews()
            io.execute {
                val result = runCatching {
                    if (grouped) {
                        DeviceSmsProvider.conversations(this, searchText, limit + 1) { inboxPreferences.includes(view, it) }
                    } else {
                        val threads = DeviceSmsProvider.conversations(this, limit = Int.MAX_VALUE).associateBy { it.thread }
                        DeviceSmsProvider.messages(this, limit = limit + 1) { message ->
                            val summary = threads[message.thread] ?: message
                            val matchesSearch = searchText.isBlank() || message.address.contains(searchText, true) ||
                                message.body.contains(searchText, true) || summary.address.contains(searchText, true)
                            matchesSearch && inboxPreferences.includes(view, message, inboxPreferences.isArchived(summary))
                        }.map { message ->
                            if (message.address.isBlank()) message.copy(address = threads[message.thread]?.address.orEmpty())
                            else message
                        }
                    }
                }
                runOnUiThread {if(isDestroyed||version!=generation||expected!=searchVersion)return@runOnUiThread
                    list.removeAllViews()
                    result.onSuccess { rows ->
                        if(rows.isEmpty())ui.text(list, if (searchText.isBlank()) "Nothing in ${view.label}." else "No matching messages.",14f,false,ReferenceUi.MUTED)
                        var lastDay = ""
                        rows.take(limit).forEach { message ->
                            val day = inboxDay(message.date)
                            if (day != lastDay) {
                                ui.text(list, day, 12f, true, ReferenceUi.MUTED).apply {
                                    setPadding(ui.d(4), ui.d(9), 0, ui.d(7))
                                    if (Build.VERSION.SDK_INT >= 28) isAccessibilityHeading = true
                                }
                                lastDay = day
                            }
                            val select: (() -> Unit)? = if (selecting) ({
                                if (selected.remove(message.thread) == null) selected[message.thread] = message
                                drawSelection()
                            }) else null
                            inboxCard(list, message, grouped, message.thread in selected, select)
                        }
                        if(rows.size>limit)ui.button(list,if(grouped) "Load older conversations" else "Load older messages",false){threadLimit+=100;draw()}
                    }.onFailure{ui.text(list,"Messaging access changed. Return and retry after checking the default SMS role.",13f)}
                }
            }
        }
        fun drawFilters() {
            filters.removeAllViews()
            InboxView.entries.forEach { view ->
                val chip = ui.column()
                filters.addView(chip, LinearLayout.LayoutParams(-2, -2).apply { marginEnd = ui.d(6) })
                ui.button(chip, view.label, view == inboxView) {
                    if (inboxView == view) return@button
                    inboxView = view
                    threadLimit = 100
                    selected.clear()
                    drawFilters()
                    draw()
                }.apply {
                    isSelected = view == inboxView
                    minWidth = ui.d(60)
                }
            }
        }
        redrawInbox = ::draw
        val delayedSearch = Runnable { draw() }
        inboxSearch = delayedSearch
        grouping.setOnCheckedChangeListener { _, checked ->
            inboxPreferences.groupBySender = checked
            threadLimit = 100
            draw()
        }
        drawFilters()
        MobileUi.watch(search) {
            query = it.trim()
            threadLimit = 100
            searchVersion++
            handler.removeCallbacks(delayedSearch)
            handler.postDelayed(delayedSearch, 200)
        }
        draw()
        val drafts=prefs.all.keys.filter{it.startsWith("draft/")&&!it.endsWith("/attachment")&&!it.endsWith("/mime")&&prefs.getString(it,"").orEmpty().isNotBlank()}
        if(drafts.isNotEmpty())ui.button(page,"Saved drafts (${drafts.size})",false){ui.choice("Resume a device draft",drafts.map{it.removePrefix("draft/").ifBlank{"New message"}}){selected->address=selected.takeUnless{it=="New message"}.orEmpty();loadDraft();editor=true;render()}}
        ui.button(footer,"New SMS / MMS"){address="";text="";attachment="";loadDraft();editor=true;render()}
        val line=ui.row();val left=ui.column();val right=ui.column();ui.button(left,"Outbox",false){queueOffset=0;queuePage=true;render()};ui.button(right,"Settings",false){settings()};line.addView(left,LinearLayout.LayoutParams(0,-2,1f));line.addView(right,LinearLayout.LayoutParams(0,-2,1f));footer.addView(line)
    }

    private fun inboxCard(list: LinearLayout, message: DeviceMessage, grouped: Boolean, selected: Boolean, select: (() -> Unit)?) {
        val card = ui.card(list)
        val sender = message.address.ifBlank { "Unknown sender" }
        val code = if (message.incoming) DeviceInboxRules.codeMatch(message.body) else null
        val preview = code?.let { message.body.replaceRange(it.range, "••••") } ?: message.body
        val heading = ui.row()
        card.addView(heading)
        ui.text(heading, sender, 16f, message.unread)
            .layoutParams = LinearLayout.LayoutParams(0, -2, 1f)
        if (select != null) {
            heading.addView(ui.checkbox("Select conversation with $sender", selected).apply {
                setOnCheckedChangeListener { _, _ -> select() }
            }, 0)
        }
        ui.text(heading, if (message.date > 0) clockTime(message.date) else "", 12f, false, ReferenceUi.MUTED)
        ui.text(card, if (!grouped && !message.incoming) "You: $preview" else preview, 14f, message.unread).apply {
            maxLines = 2
            ellipsize = android.text.TextUtils.TruncateAt.END
        }
        val flags = listOfNotNull(
            "Unread".takeIf { message.unread },
            "Starred".takeIf { !grouped && inboxPreferences.isStarred(message) },
            "Favorite".takeIf { inboxPreferences.isFavorite(message.thread) },
            "Muted".takeIf { inboxPreferences.isMuted(message.thread) }
        )
        if (flags.isNotEmpty()) ui.text(card, flags.joinToString(" · "), 11f, false, ReferenceUi.MUTED)
        if (code != null && select == null) {
            ui.button(card, "Copy OTP", false) { copyMessage(code.value, "OTP copied") }.apply {
                layoutParams.width = android.view.ViewGroup.LayoutParams.WRAP_CONTENT
            }
        }
        fun options() {
            if (grouped) conversationOptions(message) else messageOptions(message)
        }
        if (select == null) ui.button(heading, "⋯", false) { options() }.apply {
            contentDescription = "Options for $sender"
            layoutParams = LinearLayout.LayoutParams(ui.d(48), -2).apply { marginStart = ui.d(6) }
            minimumWidth = 0
        }
        if (select != null) {
            card.setOnClickListener { (heading.getChildAt(0) as CheckBox).toggle() }
        } else {
            card.setOnClickListener {
                if (message.thread > 0) {
                    thread = message.thread
                    address = message.address
                    messageLimit = 100
                    conversationQuery = ""
                    render()
                } else {
                    messageOptions(message)
                }
            }
            card.setOnLongClickListener { options(); true }
        }
    }

    private fun conversationOptions(message: DeviceMessage) {
        val favorite = inboxPreferences.isFavorite(message.thread)
        val muted = inboxPreferences.isMuted(message.thread)
        val archived = inboxPreferences.isArchived(message)
        val choices = listOf(
            if (message.unread) "Mark as read" else "Mark as unread",
            if (favorite) "Remove from favorites" else "Add to favorites",
            if (muted) "Unmute notifications" else "Mute notifications",
            if (archived) "Move to inbox" else "Archive conversation"
        )
        AppDialog.Builder(this).setTitle(message.address.ifBlank { "Conversation options" })
            .setItems(choices.toTypedArray()) { _, choice ->
                when (choice) {
                    0 -> io.execute {
                        val result = runCatching {
                            if (message.unread) DeviceSmsProvider.read(this, message.thread)
                            else DeviceSmsProvider.markUnread(this, message.thread)
                        }
                        runOnUiThread {
                            if (!isDestroyed) result.onSuccess {
                                if (message.unread) getSystemService(NotificationManager::class.java).cancel(message.thread.toInt())
                                redrawInbox?.invoke()
                            }.onFailure { error("Could not change the read status.") }
                        }
                    }
                    1 -> { inboxPreferences.setFavorite(message.thread, !favorite); redrawInbox?.invoke() }
                    2 -> {
                        inboxPreferences.setMuted(message.thread, !muted)
                        if (!muted) getSystemService(NotificationManager::class.java).cancel(message.thread.toInt())
                        redrawInbox?.invoke()
                    }
                    3 -> { inboxPreferences.setArchived(message, !archived); redrawInbox?.invoke() }
                }
            }.show()
    }

    private fun copyMessage(value: String, confirmation: String) {
        if (locked || !DefaultSmsAccess.allowed(this)) return
        val clip = ClipData.newPlainText("Message", value)
        clip.description.extras = PersistableBundle().apply { putBoolean("android.content.extra.IS_SENSITIVE", true) }
        getSystemService(ClipboardManager::class.java).setPrimaryClip(clip)
        if (Build.VERSION.SDK_INT < 33) Toast.makeText(this, confirmation, Toast.LENGTH_SHORT).show()
    }
    private fun conversation(){
        val items = cached.take(messageLimit).asReversed()
        items.lastOrNull()?.address?.takeIf { it.isNotBlank() }?.let { address = it }
        ui.text(page, address.ifBlank { "Unknown sender" }, 16f, true)
        ui.button(page, if (conversationQuery.isBlank()) "Find in conversation" else "Clear search", false) {
            if (conversationQuery.isNotBlank()) {
                conversationQuery = ""
                messageLimit = 100
                render()
            } else {
                val input = ui.detachedInput("Words to find")
                AppDialog.Builder(this).setTitle("Find in conversation").setView(input)
                    .setNegativeButton("Cancel", null).setPositiveButton("Find") { _, _ ->
                        conversationQuery = input.text.toString().trim()
                        messageLimit = 100
                        render()
                    }.show()
            }
        }
        if (conversationQuery.isNotBlank()) {
            ui.text(page, if (items.isEmpty()) "No matches for “$conversationQuery”" else "Results for “$conversationQuery”", 13f)
        }
        DeviceMessageStore(this).use{store->val ops=store.operations().associateBy{it.optString("provider_uri")}
            items.forEach{item->val card=ui.card(page,if(item.incoming)android.graphics.Color.WHITE else 0xFFE5EEFF.toInt());ui.text(card,item.body,15f);ui.text(card,time(item.date)+" · "+(ops[item.uri]?.optString("state")?.replaceFirstChar{it.uppercase()}?:item.status),11f,false,ReferenceUi.MUTED)
                item.attachments.forEach{(uri,mime)->ui.button(card,"Open ${mime.substringBefore('/')} attachment",false){runCatching{startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri,mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))}.onFailure{error("No app can open this attachment type")}}}
                if(item.status=="Download required")store.operations().firstOrNull{it.optString("provider_uri")==item.uri}?.let{op->ui.button(card,"Download MMS"){download(op.getString("id"))}}
                if (item.incoming) DeviceInboxRules.codeMatch(item.body)?.let { code ->
                    ui.button(card, "Copy OTP", false) { copyMessage(code.value, "OTP copied") }
                }
                ui.button(card,"Message options",false){ messageOptions(item) }
            }}
        if(cached.size>messageLimit)ui.button(page,"Load older messages",false){messageLimit+=100;render()}
        if(items.any{it.unread})runCatching{DeviceSmsProvider.read(this,thread)};getSystemService(NotificationManager::class.java).cancel(thread.toInt())
        ui.button(footer,"Reply"){text="";attachment="";loadDraft();editor=true;render()};ui.button(footer,"Conversations",false){thread=0;render()}
    }
    private fun messageOptions(item: DeviceMessage) {
        val actions = linkedMapOf<String, () -> Unit>()
        actions[if (item.incoming) "Reply" else "Send again"] = {
            address = item.address
            text = if (item.incoming) "" else item.body
            attachment = ""
            mime = ""
            editor = true
            render()
        }
        if (item.incoming) DeviceInboxRules.codeMatch(item.body)?.let { code ->
            actions["Copy OTP"] = { copyMessage(code.value, "OTP copied") }
        }
        val starred = inboxPreferences.isStarred(item)
        actions[if (starred) "Remove star" else "Star message"] = {
            inboxPreferences.setStarred(item, !starred)
            redrawInbox?.invoke()
        }
        if (item.body.isNotBlank()) {
            actions["Copy message"] = { copyMessage(item.body, "Message copied") }
            actions["Forward text"] = {
                address = ""
                text = item.body
                attachment = ""
                mime = ""
                editor = true
                render()
            }
        }
        actions["Delete message"] = { confirmDeleteMessage(item) }
        AppDialog.Builder(this).setTitle("Message options").setItems(actions.keys.toTypedArray()) { _, index ->
            actions.values.elementAt(index)()
        }.show()
    }

    private fun confirmDeleteMessage(item: DeviceMessage) {
        AppDialog.Builder(this).setTitle("Delete this message?")
            .setMessage("This removes the message from this device and cancels any unsent local operation for it. Messages already handed to the carrier may still arrive.")
            .setNegativeButton("Cancel", null).setPositiveButton("Delete") { _, _ ->
                runCatching {
                    DeviceMessageStore(this).use { store ->
                        store.operations().filter {
                            it.optString("provider_uri") == item.uri && it.optString("state") in listOf("queued", "paused")
                        }.forEach {
                            store.put(it.put("state", "cancelled"))
                            DeviceSending.syncBridge(this, it)
                        }
                    }
                    DeviceSmsProvider.delete(this, item)
                    inboxPreferences.setStarred(item, false)
                }.onFailure { error(it.message.orEmpty()) }
                render()
            }.show()
    }
    private fun draftKey()="draft/"+address
    private fun saveDraft(){prefs.edit().putString(draftKey(),text).putString(draftKey()+"/attachment",attachment).putString(draftKey()+"/mime",mime).apply()}
    private fun loadDraft(){text=prefs.getString(draftKey(),"").orEmpty();attachment=prefs.getString(draftKey()+"/attachment","").orEmpty();mime=prefs.getString(draftKey()+"/mime","").orEmpty()}
    private fun compose(){
        val number=ui.input(page,"Mobile number",address);number.inputType=android.text.InputType.TYPE_CLASS_PHONE
        val body=ui.input(page,"Your SMS or MMS message",text,true)
        ui.text(page,if(attachment.isBlank())"SMS · multipart messages supported"else"MMS attachment selected · carrier mobile data required",12f,true)
        val info=ui.text(page,"",12f,false,ReferenceUi.MUTED)
        fun count(){val (parts,encoding)=ComposerState.segments(body.text.toString());info.text="$parts SMS segment(s) · $encoding. Carrier charges apply."};count()
        MobileUi.watch(number){address=it};MobileUi.watch(body){text=it;saveDraft();count()}
        ui.button(page,"Add image / audio / video",false){text=body.text.toString();address=number.text.toString();saveDraft();startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply{type="*/*";addCategory(Intent.CATEGORY_OPENABLE);putExtra(Intent.EXTRA_MIME_TYPES,arrayOf("image/*","audio/*","video/*"))},703)}
        if(attachment.isNotBlank())ui.button(page,"Remove attachment",false){attachment="";mime="";saveDraft();render()}
        ui.button(page,"${DeviceSending.simLabel(this)} · Change",false){simPicker()}
        ui.button(footer,"Review message"){
            address=number.text.toString();text=body.text.toString();saveDraft()
            runCatching{DeviceAddresses.recipients(address);require(text.isNotBlank()||attachment.isNotBlank()){ "Enter a message" }}.onFailure{error(it.message.orEmpty())}.onSuccess{
                AppDialog.Builder(this).setTitle("Send ${if(attachment.isBlank())"SMS"else"MMS"}?").setMessage("To (${DeviceAddresses.recipients(address).size} unique recipient(s), individual copies): $address\n\n$text\n\n${if(attachment.isNotBlank())"Includes attachment. "else""}SIM ${DeviceSending.selectedSim(this)}. ${if(attachment.isBlank())"${ComposerState.segments(text).first} segment(s) per recipient; ${ComposerState.segments(text).first*DeviceAddresses.recipients(address).size} total SMS segments."else"MMS uses carrier mobile data."} Carrier charges apply. Sent is not delivery or read confirmation.")
                    .setNegativeButton("Back to edit",null).setPositiveButton("Confirm & send"){_,_->runCatching{DeviceAddresses.recipients(address).forEach { DeviceSending.enqueue(this,it,text,attachment,mime) };DeviceSending.start(this);prefs.edit().remove(draftKey()).remove(draftKey()+"/attachment").remove(draftKey()+"/mime").apply();editor=false;queuePage=true;render()}.onFailure{error(it.message.orEmpty())}}.show()
            }
        }
        ui.button(footer,"Save draft & close",false){address=number.text.toString();text=body.text.toString();saveDraft();editor=false;thread=0;render()}
    }
    private fun queue(){
        ui.text(page,"Only messages explicitly authorized on this phone can send. Unknown outcomes require review; there is no automatic retry.",13f,false,ReferenceUi.MUTED)
        DeviceMessageStore(this).use{store->val ops=store.page(queueOffset);if(ops.isEmpty())ui.text(page,"No queued messages on this page")
            ui.text(page,"Queue history · page ${queueOffset/50+1}",12f,false,ReferenceUi.MUTED)
            ops.forEach{op->val card=ui.card(page);ui.text(card,op.optString("phone"),14f,true);ui.text(card,op.optString("body"),13f).maxLines=2;ui.text(card,op.optString("state").replaceFirstChar{it.uppercase()}+" · "+time(op.optLong("created")),12f,true);ui.text(card,op.optString("error"),12f,false,ReferenceUi.MUTED)
                if(op.optString("kind")=="mms_download"&&op.optString("state") in listOf("download_required","failed","unknown"))ui.button(card,"Download / retry MMS",false){download(op.getString("id"))}
                else if(op.optString("state") in listOf("failed","unknown","sent","delivered"))ui.button(card,"Review send again",false){AppDialog.Builder(this).setTitle("Possible duplicate message").setMessage("The earlier message may already have reached the recipient. Sending again creates a new operation; carrier charges apply.").setNegativeButton("Cancel",null).setPositiveButton("Review"){_,_->address=op.getString("phone");text=op.getString("body");attachment=op.optString("attachment");mime=op.optString("mime");editor=true;queuePage=false;render()}.show()}
            }}
        val navigation=ui.row();val prev=ui.column();val next=ui.column();ui.button(prev,"Newer",false){queueOffset=(queueOffset-50).coerceAtLeast(0);render()};ui.button(next,"Older",false){queueOffset+=50;render()};navigation.addView(prev,LinearLayout.LayoutParams(0,-2,1f));navigation.addView(next,LinearLayout.LayoutParams(0,-2,1f));page.addView(navigation)
        ui.button(footer,"Pause queue",false){runCatching{DeviceSending.start(this,"PAUSE")}.onFailure{error(it.message.orEmpty())};handler.postDelayed({render()},300)}
        ui.button(footer,"Resume reviewed queue"){runCatching{DefaultSmsAccess.require(this);DeviceSending.start(this,"RESUME")}.onFailure{error(it.message.orEmpty())};handler.postDelayed({render()},300)}
        ui.button(footer,"Cancel remaining",false){AppDialog.Builder(this).setTitle("Cancel unsent messages?").setMessage("Queued and paused messages will be cancelled. Messages already handed to the modem cannot be recalled.").setNegativeButton("Keep queue",null).setPositiveButton("Cancel remaining"){_,_->DeviceSending.start(this,"CANCEL");handler.postDelayed({render()},300)}.show()}
        ui.button(footer,"Refresh / conversations",false){queuePage=false;thread=0;render()}
    }
    private fun download(id:String){val progress=PopupProgress(this).apply{setTitle("Starting MMS download");show()};io.execute{val result=runCatching{DeviceMms.download(this,id)};runOnUiThread{progress.dismiss();result.onFailure{error(it.message.orEmpty())};queuePage=true;render()}}}
    private fun simPicker(){
        if(!DefaultSmsAccess.held(this)){render();return}
        if(checkSelfPermission(Manifest.permission.READ_PHONE_STATE)!=PackageManager.PERMISSION_GRANTED){AppDialog.Builder(this).setTitle("Show active SIM names").setMessage("Phone-state permission is used only to list active SIMs and validate the selected subscription. No call logs are accessed.").setNegativeButton("Use Android default",null).setPositiveButton("Continue"){_,_->requestPermissions(arrayOf(Manifest.permission.READ_PHONE_STATE),704)}.show();return}
        val sims=getSystemService(SubscriptionManager::class.java).activeSubscriptionInfoList.orEmpty()
        ui.choice("SMS SIM",listOf("Android default SMS SIM")+sims.map{"${it.displayName} · slot ${it.simSlotIndex+1}"}){choice->val i=(listOf("Android default SMS SIM")+sims.map{"${it.displayName} · slot ${it.simSlotIndex+1}"}).indexOf(choice);getSharedPreferences("settings",0).edit().putInt("sim",if(i<=0)-1 else sims[i-1].subscriptionId).apply();DeviceMessageStore(this).use{store->store.operations().filter{it.optString("state")=="queued"}.forEach{store.put(it.put("state","paused").put("error","SIM selection changed. Review sending again on the selected SIM."))}};render()}
    }
    private fun settings(){val sheet=PopupSurface(this);sheet.heading("Device messaging settings","Local SMS/MMS and queue controls")
        ui.text(sheet.content,"Default SMS: ${if(DefaultSmsAccess.held(this))"BestSchool"else"Another app"}",15f,true)
        ui.button(sheet.content,"Select SMS SIM",false){sheet.dialog.dismiss();simPicker()}
        val seconds=ui.input(sheet.content,"Seconds between messages",getSharedPreferences("settings",0).getInt("sms_pace_seconds",4).toString());seconds.inputType=android.text.InputType.TYPE_CLASS_NUMBER
        ui.text(sheet.content,"Use 3–30 seconds. Android/carrier rate limits and prompts still apply. No unlimited or guaranteed sending.",12f,false,ReferenceUi.MUTED)
        val retained=File(filesDir,"device-mms").listFiles().orEmpty().filter{it.name.startsWith("unparsed-")&&it.extension=="pdu"}
        if(retained.isNotEmpty())ui.button(sheet.content,"Review retained carrier packets (${retained.size})",false){
            AppDialog.Builder(this).setTitle("Unrecognized MMS packets")
                .setMessage("${retained.size} carrier packet(s) were retained privately because decoding was unsupported. Retry processing after checking messaging permissions, or delete these retained packets. Nothing is uploaded.")
                .setPositiveButton("Retry processing"){_,_->io.execute{var recovered=0;retained.forEach{file->runCatching{DefaultSmsAccess.require(this);DeviceMms.incoming(this,Intent().putExtra("data",file.readBytes()));file.delete();recovered++}};runOnUiThread{error("Recovered $recovered of ${retained.size} packets. Unrecognized packets remain local.")}}}
                .setNegativeButton("Keep",null).setNeutralButton("Delete retained packets"){_,_->AppDialog.Builder(this).setTitle("Delete retained MMS packets?").setMessage("This permanently deletes the unrecognized carrier packets listed here.").setNegativeButton("Keep",null).setPositiveButton("Delete"){_,_->retained.forEach{it.delete()};sheet.dialog.dismiss()}.show()}.show()
        }
        sheet.action("Save sending pace"){val value=seconds.text.toString().toIntOrNull();if(value==null||value !in 3..30)seconds.error="Enter 3 to 30"else{getSharedPreferences("settings",0).edit().putInt("sms_pace_seconds",value).apply();sheet.dialog.dismiss()}}
        sheet.action("Change default SMS app",false){startActivity(Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS))};sheet.action("Close",false){sheet.dialog.dismiss()};sheet.show()
    }
    private fun time(value:Long)=java.text.SimpleDateFormat("d MMM · h:mm a",java.util.Locale.getDefault()).format(java.util.Date(value))
    private fun clockTime(value: Long): String =
        android.text.format.DateFormat.getTimeFormat(this).format(java.util.Date(value))

    private fun inboxDay(value: Long): String {
        if (value <= 0) return "Unknown date"
        val date = java.time.Instant.ofEpochMilli(value).atZone(java.time.ZoneId.systemDefault())
        val today = java.time.LocalDate.now()
        val locale = java.util.Locale.getDefault()
        return when (date.toLocalDate()) {
            today -> "Today"
            today.minusDays(1) -> "Yesterday"
            else -> date.format(java.time.format.DateTimeFormatter.ofPattern(if (date.year == today.year) "d MMM" else "d MMM yyyy", locale))
        }
    }
    private fun error(message:String){AppDialog.Builder(this).setTitle("Messaging needs attention").setMessage(message).setPositiveButton("OK",null).show()}
}
