package app.bestschool.sms

import java.time.*

object HistoryDates {
    fun local(value: String, phoneRecord: Boolean, zone: ZoneId = ZoneId.systemDefault()): ZonedDateTime? = runCatching {
        val normalized = value.trim().replace(' ', 'T')
        runCatching { OffsetDateTime.parse(normalized).atZoneSameInstant(zone) }.getOrElse {
            LocalDateTime.parse(normalized).atZone(if (phoneRecord) zone else ZoneOffset.UTC).withZoneSameInstant(zone)
        }
    }.getOrNull()
}
