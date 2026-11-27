package app.bestschool.sms

/** Keeps deliberate empty selections and the master checkbox consistent after refresh/search. */
class AudienceSelection {
    val selected = linkedSetOf<String>()
    private var initialized = false
    fun loaded(allKeys:Set<String>, eligible:Set<String>) {
        selected.retainAll(allKeys)
        if(!initialized) { selected.addAll(eligible); initialized=true }
    }
    fun all(keys:Collection<String>) = keys.isNotEmpty() && keys.all { it in selected }
    fun set(key:String,checked:Boolean) { if(checked)selected.add(key)else selected.remove(key) }
    fun setAll(keys:Collection<String>,checked:Boolean) { if(checked)selected.addAll(keys)else selected.removeAll(keys.toSet()) }
}
