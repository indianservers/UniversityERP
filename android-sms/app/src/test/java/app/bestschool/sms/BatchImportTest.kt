package app.bestschool.sms

import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class BatchImportTest {
    @Test fun quotedMultilineAndBom() { val rows=BatchImport.csv("\uFEFFName,Mobile,Message\r\nParent,9876543210,\"Hello, parent\nSay \"\"yes\"\"\"\r\n");assertEquals("Hello, parent\nSay \"yes\"",rows[1][2]);assertEquals(2,rows.size) }
    @Test fun validatesRowsAndExactDuplicates() { val result=BatchImport.validate(BatchImport.csv("Name,Mobile,Message,Reference\nA,9876543210,Hello,A\nB,+919876543210,Hello,B\nC,,Hello,C\nD,9876543210,Other,D"),"91");assertEquals(2,result.valid.length());assertEquals(1,result.duplicates);assertEquals(1,result.invalid.size);assertEquals(4,result.total) }
    @Test fun scientificNotationPhone() {val result=BatchImport.validate(listOf(listOf("Name","Mobile","Message"),listOf("Parent","9.87654321E9","Hello")),"91");assertEquals("+919876543210",result.valid.getJSONObject(0).getString("mobile_number"))}
    @Test(expected=IllegalArgumentException::class) fun unclosedCsvRejected() {BatchImport.csv("Name,Mobile,Message\nParent,123,\"Hello")}
    @Test(expected=IllegalArgumentException::class) fun missingHeaderRejected() {BatchImport.validate(listOf(listOf("Something","Else"),listOf("A","B")),"91")}
    @Test fun unresolvedTokensExcluded() {val result=BatchImport.validate(BatchImport.csv("Name,Mobile,Message\nParent,9876543210,Hi %StudName%"),"91");assertEquals(1,result.invalid.size);assertEquals(0,result.valid.length())}
    private fun workbook(xml:String):ByteArray {val bytes=ByteArrayOutputStream();ZipOutputStream(bytes).use{it.putNextEntry(ZipEntry("xl/worksheets/sheet1.xml"));it.write(xml.toByteArray());it.closeEntry()};return bytes.toByteArray()}
    @Test fun xlsxInlineStringsAndSparseCells() {val rows=BatchImport.xlsx(workbook("<worksheet><sheetData><row><c r='A1' t='inlineStr'><is><t>Name</t></is></c><c r='C1' t='inlineStr'><is><t>Message</t></is></c></row></sheetData></worksheet>"));assertEquals(listOf("Name","","Message"),rows.single())}
    @Test(expected=IllegalArgumentException::class) fun xlsxFormulaRejected() {BatchImport.xlsx(workbook("<worksheet><sheetData><row><c r='A1'><f>1+1</f><v>2</v></c></row></sheetData></worksheet>"))}
    @Test(expected=IllegalArgumentException::class) fun xlsxEntityDeclarationRejected() {BatchImport.xlsx(workbook("<!DOCTYPE x [<!ENTITY secret SYSTEM 'file:///etc/passwd'>]><worksheet/>"))}
}
