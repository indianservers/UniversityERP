export function feeDate(value){
    const text=String(value||'').trim();
    const iso=text.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[ T])/);
    if(iso)return `${iso[1]}-${iso[2]}-${iso[3]}`;
    const legacy=text.match(/^(\d{2})[-/](\d{2})[-/](\d{4})(?:$|[ T])/);
    return legacy?`${legacy[3]}-${legacy[2]}-${legacy[1]}`:'';
}
export function todaysFeeSummary(history,today){
    const rows=history.filter(row=>feeDate(row.On_Date)===today);
    const receipts=new Set(rows.map(row=>row.Fee_Reciept_No).filter(id=>id!==null&&id!==undefined&&String(id).trim()!==''));
    return {collected:rows.reduce((sum,row)=>sum+(Number.isFinite(Number(row.Amount_Paid))?Number(row.Amount_Paid):0),0),receipts:receipts.size};
}
