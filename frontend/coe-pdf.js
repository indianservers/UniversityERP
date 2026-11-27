import { AnnotationMode, getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { apiFetch } from './common/common.js';

GlobalWorkerOptions.workerSrc = worker;
const assetRoot = import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : `${import.meta.env.BASE_URL}vendor/coe-pdf/`;

export async function renderBooklet(host, path, {node, button, field, initialPage = 1, pageChanged, ready}) {
    if (!host.isConnected) return;
    const abort = new AbortController();
    let loading;
    let task;
    let observer;
    let renderVersion = 0;
    const dispose = new MutationObserver(() => {
        if (host.isConnected) return;
        dispose.disconnect();
        observer?.disconnect();
        abort.abort();
        task?.cancel();
        loading?.destroy().catch(() => {});
    });
    dispose.observe(document.body, {childList:true, subtree:true});
    const status = node('p','Loading booklet…',{role:'status'});
    host.replaceChildren(status);
    try {
        const response = await apiFetch(path,{cache:'no-store',signal:abort.signal});
        if (!response.ok) throw new Error('Booklet access is unavailable.');
        const bytes = await response.arrayBuffer();
        if (abort.signal.aborted) return;
        loading = getDocument({
            data:bytes, enableXfa:false, stopAtErrors:true,
            wasmUrl:assetRoot + 'wasm/', cMapUrl:assetRoot + 'cmaps/', cMapPacked:true,
            standardFontDataUrl:assetRoot + 'standard_fonts/',
        });
        const pdf = await loading.promise;
        if (abort.signal.aborted) return;
        let pageNumber = Math.min(pdf.numPages,Math.max(1,initialPage));
        let zoom = 1;
        let fit = true;
        let rotation = 0;
        const pageField = node('input',null,{type:'number',min:'1',max:pdf.numPages,required:'','aria-label':'PDF page'});
        const viewport = node('div',null,{class:'pdf-viewport',tabindex:'0','aria-label':'Booklet page preview'});
        const thumbnailList = node('div',null,{class:'pdf-thumbnails','aria-label':'Page thumbnails'});
        const thumbnails = node('details',null,{class:'pdf-thumbnail-panel'});
        thumbnails.append(node('summary','Page thumbnails'),thumbnailList);
        const toolbar = node('div',null,{class:'pdf-toolbar'});
        const previous = button('Previous page',() => changePage(pageNumber - 1));
        const next = button('Next page',() => changePage(pageNumber + 1));
        const zoomOut = button('Zoom out',() => changeZoom(-.2));
        const zoomIn = button('Zoom in',() => changeZoom(.2));
        const fitButton = button('Fit width',() => { fit = true; draw(); });
        fitButton.setAttribute('aria-pressed','true');
        const rotate = button('Rotate',() => { rotation = (rotation + 90) % 360; draw(); });
        const pageForm = node('form',null,{class:'pdf-page-form'});
        pageForm.append(field('Page',pageField),node('span',`of ${pdf.numPages}`),
            node('button','Go',{type:'submit'}));
        pageForm.addEventListener('submit',event => {
            event.preventDefault();
            if (pageField.reportValidity()) changePage(pageField.valueAsNumber);
        });
        toolbar.append(previous,next,pageForm,zoomOut,zoomIn,fitButton,rotate);
        status.textContent = '';
        host.append(toolbar,thumbnails,viewport);
        let fitScale = 1;
        let resizeWidth = 0;
        let shownPage = 0;
        function changePage(value) {
            pageNumber = Math.min(pdf.numPages,Math.max(1,value));
            pageChanged?.(pageNumber);
            draw();
            if (thumbnails.open && Math.abs(shownPage - pageNumber) > 3) showThumbnails();
            else updateThumbnails();
        }
        function changeZoom(delta) {
            zoom = Math.max(.2,Math.min(4,(fit ? fitScale : zoom) + delta));
            fit = false;
            draw();
        }
        function updateThumbnails() {
            for (const item of thumbnailList.children) {
                item.setAttribute('aria-current',String(Number(item.dataset.page) === pageNumber));
            }
        }
        async function showThumbnails() {
            const center = pageNumber;
            shownPage = center;
            thumbnailList.replaceChildren();
            for (let i = Math.max(1,center - 5); i <= Math.min(pdf.numPages,center + 5); i++) {
                const thumbnail = button(`Page ${i}`,() => changePage(i));
                thumbnail.dataset.page = i;
                thumbnailList.append(thumbnail);
                try {
                    const leaf = await pdf.getPage(i);
                    if (!thumbnail.isConnected || shownPage !== center || !thumbnails.open) return;
                    const canvas = node('canvas',null,{'aria-hidden':'true'});
                    const original = leaf.getViewport({scale:1});
                    const mini = leaf.getViewport({scale:Math.min(70 / original.width,100 / original.height)});
                    canvas.width = Math.ceil(mini.width);
                    canvas.height = Math.ceil(mini.height);
                    await leaf.render({canvas,viewport:mini,annotationMode:AnnotationMode.DISABLE}).promise;
                    if (thumbnail.isConnected) thumbnail.prepend(canvas);
                } catch {
                    // A page link remains available when its preview cannot render.
                }
            }
            updateThumbnails();
        }
        thumbnails.addEventListener('toggle',() => { if (thumbnails.open) showThumbnails(); });
        async function draw() {
            const current = ++renderVersion;
            task?.cancel();
            pageField.value = pageNumber;
            previous.disabled = pageNumber === 1;
            next.disabled = pageNumber === pdf.numPages;
            fitButton.setAttribute('aria-pressed',String(fit));
            const selected = pageNumber;
            viewport.setAttribute('aria-busy','true');
            status.textContent = `Rendering page ${selected}…`;
            try {
                const leaf = await pdf.getPage(selected);
                if (current !== renderVersion || abort.signal.aborted) return;
                const angle = (leaf.rotate + rotation) % 360;
                const base = leaf.getViewport({scale:1,rotation:angle});
                const innerWidth = Math.max(120,viewport.clientWidth - 24);
                fitScale = Math.min(4,innerWidth / base.width);
                const viewScale = fit ? fitScale : zoom;
                const pageView = leaf.getViewport({scale:viewScale,rotation:angle});
                const output = Math.min(devicePixelRatio || 1,2,Math.sqrt(12000000 / (pageView.width * pageView.height)));
                const canvas = node('canvas',null,{role:'img','aria-label':`Answer booklet page ${selected}`});
                canvas.width = Math.max(1,Math.floor(pageView.width * output));
                canvas.height = Math.max(1,Math.floor(pageView.height * output));
                canvas.style.width = pageView.width + 'px';
                canvas.style.height = pageView.height + 'px';
                task = leaf.render({canvas,viewport:pageView,transform:[output,0,0,output,0,0],annotationMode:AnnotationMode.DISABLE});
                await task.promise;
                if (current !== renderVersion || abort.signal.aborted) return;
                viewport.replaceChildren(canvas);
                viewport.scrollTo(0,0);
                status.textContent = `Page ${selected} of ${pdf.numPages} · ${Math.round(viewScale * 100)}%`;
            } catch (error) {
                if (current !== renderVersion || abort.signal.aborted || error.name === 'RenderingCancelledException') return;
                viewport.replaceChildren();
                status.textContent = 'This page could not be displayed. Open the PDF in a new tab.';
            } finally {
                if (current === renderVersion) viewport.removeAttribute('aria-busy');
            }
        }
        observer = new ResizeObserver(() => {
            if (!fit || viewport.clientWidth === resizeWidth) return;
            resizeWidth = viewport.clientWidth;
            draw();
        });
        observer.observe(viewport);
        ready?.({getPage:() => pageNumber, goTo:changePage, getPageCount:() => pdf.numPages,
            async renderPage(number, width) {
                const leaf = await pdf.getPage(number);
                const base = leaf.getViewport({scale:1});
                const view = leaf.getViewport({scale:Math.min(width / base.width, width * 1.5 / base.height)});
                const canvas = node('canvas');
                canvas.width = Math.max(1, Math.ceil(view.width));
                canvas.height = Math.max(1, Math.ceil(view.height));
                await leaf.render({canvas, viewport:view, background:'#ffffff', annotationMode:AnnotationMode.DISABLE}).promise;
                return canvas;
            },
        });
        draw();
    } catch {

        if (!abort.signal.aborted) status.textContent = 'The booklet could not be displayed. Open the PDF in a new tab.';
    }
}


