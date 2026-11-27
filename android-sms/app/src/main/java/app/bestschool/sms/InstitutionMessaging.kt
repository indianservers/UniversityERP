package app.bestschool.sms

/** Authentication is process-memory only. Personal device messaging has no ERP dependency. */
object InstitutionMessaging { @Volatile var sessionScope:String="" }

object DeviceProcess { val id:String=java.util.UUID.randomUUID().toString() }
