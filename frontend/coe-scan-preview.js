import { apiFetch } from './common/common.js';
import { renderBooklet } from './coe-pdf.js';

export function scanPreview(host, route, filename, {node, button, field, save, suggest, minimumPages}) {
    renderBooklet(host, route, {node, button, field, ready(pdf) {
        const tools = node('div', null, {class:'stack'});
        const message = node('p', `${pdf.getPageCount()} pages`, {role:'status'});
        const actions = node('div', null, {class:'fields'});
        const rotations = new Map();
        function action(label, work) {
            const control = button(label, async () => {
                control.disabled = true;
                try { await work(); }
                catch (error) { message.textContent = error.message || 'The PDF could not be processed.'; }
                finally { control.disabled = false; }
            });
            return control;
        }
        actions.append(action('Read barcode or QR', async () => {
            const currentPage = pdf.getPage();
            const visible = host.querySelector(`canvas[aria-label="Answer booklet page ${currentPage}"]`);
            const canvas = visible || await pdf.renderPage(currentPage, 600);
            const pixels = source => source.getContext('2d').getImageData(0,0,source.width,source.height).data;
            const {default:readQR} = await import('jsqr');
            let value = readQR(pixels(canvas), canvas.width, canvas.height)?.data;
            if (!value) {
                const large = await pdf.renderPage(currentPage, 1200);
                const rgba = pixels(large);
                value = readQR(rgba, large.width, large.height)?.data;
                if (!value) {
                    const {BinaryBitmap, DecodeHintType, HybridBinarizer, MultiFormatReader, RGBLuminanceSource} = await import('@zxing/library');
                    const gray = new Uint8ClampedArray(large.width * large.height);
                    for (let index = 0; index < gray.length; index++) {
                        const offset = index * 4;
                        gray[index] = (rgba[offset] + rgba[offset + 1] * 2 + rgba[offset + 2]) / 4;
                    }
                    const image = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(gray, large.width, large.height)));
                    try { value = new MultiFormatReader().decode(image, new Map([[DecodeHintType.TRY_HARDER,true]])).getText(); }
                    catch { message.textContent = 'No readable barcode on this page. Enter the student ID manually.'; return; }
                }
            }
            const candidate = value.trim().replace(/^(?:student(?:_id)?|id)\s*[:=]\s*/i, '');
            message.textContent = await suggest(candidate)
                ? `Suggested student ID ${candidate}. Check the booklet before verifying.`
                : 'The barcode did not match a registered student on this paper.';
        }), action('Check pages', async () => {
            const count = pdf.getPageCount();
            const blanks = [];
            message.textContent = 'Checking pages…';
            for (let page=1; page<=count && host.isConnected; page++) {
                const canvas = await pdf.renderPage(page, 280);
                const rgba = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
                let dark = 0;
                for (let i=0; i<rgba.length; i+=4) if (rgba[i+3]>0 && rgba[i]+rgba[i+1]+rgba[i+2]<540) dark++;
                if (dark / (rgba.length / 4) < .0015) blanks.push(page);
            }
            const warnings = [];
            if (count < minimumPages()) warnings.push(`Short booklet · ${count} pages`);
            if (blanks.length) warnings.push(`Possibly blank pages · ${blanks.join(', ')}`);
            message.textContent = warnings.length ? warnings.join(' / ') : `Checked ${count} pages. No blank or short-page warning.`;
        }));
        const editor = node('details');
        const originalOrder = Array.from({length:pdf.getPageCount()}, (_,i) => i+1);
        const order = node('input', null, {type:'text', value:originalOrder.join(', '), 'aria-label':'Page order'});
        const editActions = node('div',null,{class:'fields'});
        editActions.append(field('Page order',order),button('Rotate current page', () => {
            const page = pdf.getPage();
            rotations.set(page, ((rotations.get(page) || 0) + 90) % 360);
            message.textContent = `Page ${page} rotation set to ${rotations.get(page)}°. Save adjusted PDF to apply.`;
        }),action('Save adjusted PDF', async () => {
            const pages = order.value.split(',').map(value => Number(value.trim()));
            if (pages.length !== originalOrder.length || new Set(pages).size !== pages.length
                || pages.some(page => !originalOrder.includes(page))) {
                throw new Error('Enter each page number once, separated by commas.');
            }
            if (pages.every((page,index) => page===originalOrder[index]) && ![...rotations.values()].some(Boolean)) {
                throw new Error('Change the page order or rotate a page first.');
            }
            const response = await apiFetch(route,{cache:'no-store', signal:AbortSignal.timeout(15000)});
            if (!response.ok) throw new Error('Could not load the original scan.');
            const {PDFDocument,degrees} = await import('pdf-lib');
            const source = await PDFDocument.load(await response.arrayBuffer());
            const output = await PDFDocument.create();
            const copies = await output.copyPages(source,pages.map(page=>page-1));
            for (const [index, copy] of copies.entries()) {
                copy.setRotation(degrees((copy.getRotation().angle + (rotations.get(pages[index]) || 0)) % 360));
                output.addPage(copy);
            }
            await save(new File([await output.save()], filename || 'adjusted-scan.pdf', {type:'application/pdf'}));
        }));
        editor.append(node('summary','Fix page order or rotation'),editActions);
        tools.append(actions,editor,message);
        host.prepend(tools);
    }});
}
