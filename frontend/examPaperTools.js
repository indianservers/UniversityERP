// Pure validation/import helpers shared by the editor and regression tests.
export function paperErrors({name, max, pass}) {
    const maximum=Number(max),passing=Number(pass);
    return [
        !String(name??'').trim()?'Subject name is required.':String(name).trim().length>45?'Use 45 characters or fewer.':'',
        max===''||max==null||!Number.isInteger(maximum)||maximum<=0?'Enter a positive whole number.':'',
        pass===''||pass==null||!Number.isInteger(passing)||passing<0?'Enter a whole number of 0 or more.':passing>maximum?'Pass marks cannot exceed maximum marks.':''
    ];
}
export function parsePastedRows(text, defaultMax=100, defaultPass=35) {
    const lines=String(text).split(/\r?\n/).filter(line=>line.trim());
    if(/^\s*(subject|paper)\b/i.test(lines[0]||'')&&/max/i.test(lines[0]))lines.shift();
    if(!lines.length||lines.length>12)return {rows:[],error:'Paste between 1 and 12 rows.'};
    const rows=[];
    for(let i=0;i<lines.length;i++) {
        const columns=lines[i].split('\t');
        const [name,max=defaultMax,pass=defaultPass]=columns;
        const errors=paperErrors({name,max,pass});
        if(columns.length>3||errors.some(Boolean))return {rows:[],error:`Row ${i+1}: ${columns.length>3?'Use at most three columns: Subject, Max, Pass.':errors.filter(Boolean).join(' ')}`};
        rows.push({index:i+1,name:name.trim(),max:Number(max),pass_mark:Number(pass)});
    }
    return {rows,error:''};
}
