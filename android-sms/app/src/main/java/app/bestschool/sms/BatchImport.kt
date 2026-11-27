package app.bestschool.sms

import org.json.*
import java.io.ByteArrayInputStream
import java.util.zip.ZipInputStream
import javax.xml.parsers.DocumentBuilderFactory

object BatchImport {
    data class Result(val valid:JSONArray,val invalid:List<String>,val duplicates:Int,val total:Int)
    const val TEMPLATE="Name,Mobile,Message,Reference\r\nExample parent,,Please replace this example message,EXAMPLE-ONLY\r\n"
    fun csv(raw:String):List<List<String>> {
        val rows=mutableListOf<List<String>>();var row=mutableListOf<String>();val cell=StringBuilder();var quoted=false;var i=0
        val value=raw.removePrefix("\uFEFF")
        while(i<value.length){val ch=value[i];when{ch=='"'->{if(quoted&&i+1<value.length&&value[i+1]=='"'){cell.append('"');i++}else quoted=!quoted};ch==','&&!quoted->{row.add(cell.toString());cell.setLength(0)};(ch=='\n'||ch=='\r')&&!quoted->{if(ch=='\r'&&i+1<value.length&&value[i+1]=='\n')i++;row.add(cell.toString());cell.setLength(0);if(row.any{it.isNotBlank()})rows.add(row);row=mutableListOf()};else->cell.append(ch)};i++}
        require(!quoted){"CSV contains an unclosed quoted field"};row.add(cell.toString());if(row.any{it.isNotBlank()})rows.add(row);return rows
    }
    fun xlsx(bytes:ByteArray):List<List<String>> {
        val entries=mutableMapOf<String,ByteArray>();var total=0
        ZipInputStream(ByteArrayInputStream(bytes)).use{zip->while(true){val entry=zip.nextEntry?:break;if(entry.name=="xl/sharedStrings.xml"||entry.name.startsWith("xl/worksheets/")&&entry.name.endsWith(".xml")){val out=java.io.ByteArrayOutputStream();val buffer=ByteArray(8192);while(true){val n=zip.read(buffer);if(n<0)break;total+=n;require(total<=20*1024*1024){"Expanded workbook exceeds 20 MB"};out.write(buffer,0,n)};entries[entry.name]=out.toByteArray()}}}
        fun document(data:ByteArray):org.w3c.dom.Document { require(!data.contains(0.toByte()) && !Regex("<!DOCTYPE|<!ENTITY", RegexOption.IGNORE_CASE).containsMatchIn(data.toString(Charsets.UTF_8))) { "Workbook XML declarations are not supported" };val factory=DocumentBuilderFactory.newInstance();factory.isExpandEntityReferences=false;runCatching{factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl",true)};runCatching{factory.setFeature("http://xml.org/sax/features/external-general-entities",false)};runCatching{factory.setFeature("http://xml.org/sax/features/external-parameter-entities",false)};return factory.newDocumentBuilder().parse(ByteArrayInputStream(data))}
        val shared=entries["xl/sharedStrings.xml"]?.let{val nodes=document(it).getElementsByTagName("si");(0 until nodes.length).map{nodes.item(it).textContent}}?:emptyList()
        val sheet=entries["xl/worksheets/sheet1.xml"]?:entries.entries.firstOrNull{it.key.startsWith("xl/worksheets/")}?.value?:error("Workbook has no worksheet")
        val rows=document(sheet).getElementsByTagName("row");require(rows.length<=10001){"Select at most 10,000 rows"}
        return (0 until rows.length).map{index->val cells=(rows.item(index) as org.w3c.dom.Element).getElementsByTagName("c");val values=mutableListOf<String>();repeat(cells.length){i->val cell=cells.item(i) as org.w3c.dom.Element;require(cell.getElementsByTagName("f").length==0){"Replace Excel formulas with values before importing"};val ref=cell.getAttribute("r").takeWhile{it.isLetter()};val col=ref.fold(0){n,ch->n*26+(ch.uppercaseChar()-'A'+1)}-1;require(col in 0..100){"Workbook has unsupported column positions"};while(values.size<=col)values.add("");val raw=cell.getElementsByTagName("v").item(0)?.textContent.orEmpty();values[col]=when(cell.getAttribute("t")){"s"->shared.getOrElse(raw.toIntOrNull()?:-1){""};"inlineStr"->cell.getElementsByTagName("is").item(0)?.textContent.orEmpty();else->raw}};values}.filter{row->row.any{it.isNotBlank()}}
    }
    fun validate(rows:List<List<String>>,country:String):Result {
        require(rows.size>1){"Add a header and at least one recipient row"};require(rows.size<=10001){"Select at most 10,000 rows"}
        val header=rows.first().map{it.trim().lowercase().replace(" ","_")}
        fun index(vararg names:String)=names.firstNotNullOfOrNull{header.indexOf(it).takeIf{it>=0}}?:-1

        val name=index("name","recipient_name");val phone=index("mobile","mobile_number","phone");val body=index("message","message_body");val reference=index("reference","reference_id");require(name>=0&&phone>=0&&body>=0){"Required columns: Name, Mobile, Message. Reference is optional."}
        val valid=JSONArray();val invalid=mutableListOf<String>();val seen=mutableSetOf<String>();var duplicates=0
        rows.drop(1).forEachIndexed{i,row->
            fun cell(n:Int)=row.getOrElse(n){""}.trim()
            try{val mobile=runCatching{java.math.BigDecimal(cell(phone)).toPlainString()}.getOrDefault(cell(phone));val item=JSONObject().put("recipient_name",cell(name)).put("mobile_number",mobile).put("message_body",cell(body)).put("reference_id",cell(reference));require(cell(name).isNotBlank()){"Name is empty"};val prepared=MessageTools.prepare(JSONArray().put(item),country).getJSONObject(0);val key=prepared.getString("mobile_number")+"|"+prepared.getString("message_body");if(seen.add(key))valid.put(prepared)else duplicates++}catch(e:Exception){invalid.add("Row ${i+2}: ${e.message}")}}
        return Result(valid,invalid,duplicates,rows.size-1)
    }
}
