// One page at a time. The links to the original PDFs also work without this reader.
(() => {
  const library = document.querySelector('[data-nvdr-library]');
  if (!library) return;
  const viewer = library.querySelector('.nvdr-viewer');
  if (!viewer || !viewer.showModal) return;
  const get = part => viewer.querySelector('[data-nvdr-' + part + ']');
  const image = get('image'), stage = get('stage'), select = get('page');
  const prev = get('prev'), next = get('next'), zoom = get('zoom'), close = get('close');
  const offline = document.getElementById('nvdr-saved-files');
  const files = offline ? JSON.parse(offline.textContent) : {};
  let card, number, max, label, trigger;
  function setZoom(on) {
    image.classList.toggle('nvdr-enlarged',on);
    zoom.textContent = on ? 'Fit width' : 'Zoom in';
    zoom.setAttribute('aria-pressed',String(on));
  }
  function showPage(page) {
    if (page<1 || page>max) return;
    number = page;
    get('pdf').href=card.querySelector('.nvdr-open').href.split('#')[0]+'#page='+page;
    select.value = String(page);
    prev.disabled = page===1;
    next.disabled = page===max;
    const name=card.dataset.nvdrBook+'-'+page+'.webp';
    image.alt=label+', page '+page+' of '+max;
    image.hidden=false;
    get('error').hidden=true;
    image.src=files[name] || library.dataset.nvdrLibrary+name;
    stage.scrollTop=0;
    stage.scrollLeft=0;
  }
  for (const c of library.querySelectorAll('[data-nvdr-book]')) {
    const open=c.querySelector('.nvdr-open');
    // Keep the site's PDF naming helper from turning Open into Download.
    open.hash='page=1';
    if (files[open.dataset.filename]) {
      const bytes=Uint8Array.from(atob(files[open.dataset.filename]),letter=>letter.charCodeAt(0));
      const pdf=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
      open.href=pdf+'#page=1';
      c.querySelector('.nvdr-save').href=pdf;
    }
    const read=c.querySelector('.nvdr-read');
    read.hidden=false;
    read.addEventListener('click',()=>{
      // When Historical expands a same-origin article to full height, use its outer dialog.
      if (window.parent!==window) {
        try {
          const host=parent.document.querySelector('[data-nvdr-book="'+c.dataset.nvdrBook+'"] .nvdr-read');
          if (host && !host.hidden) {host.click();return;}
        } catch {}
      }
      card=c;trigger=read;
      label=c.querySelector('.nvdr-name').textContent;
      get('title').textContent=label;
      max=Number(c.dataset.count);
      select.replaceChildren();
      for(let page=1;page<=max;page++) select.add(new Option(String(page),String(page)));
      get('total').textContent='of '+max;
      viewer.showModal();
      setZoom(false);
      showPage(1);
      close.focus({preventScroll:true});
    });
  }
  image.addEventListener('error',()=>{image.hidden=true;get('error').hidden=false;});
  select.addEventListener('change',()=>showPage(Number(select.value)));
  prev.addEventListener('click',()=>showPage(number-1));
  next.addEventListener('click',()=>showPage(number+1));
  zoom.addEventListener('click',()=>{setZoom(!image.classList.contains('nvdr-enlarged'));stage.scrollLeft=0;});
  image.addEventListener('click',event=>{
    const rect=image.getBoundingClientRect();
    const fx=(event.clientX-rect.left)/rect.width, fy=(event.clientY-rect.top)/rect.height;
    setZoom(!image.classList.contains('nvdr-enlarged'));
    stage.scrollLeft=fx*image.clientWidth-stage.clientWidth/2;
    stage.scrollTop=fy*image.clientHeight-stage.clientHeight/2;
  });
  viewer.addEventListener('keydown',event=>{
    if(event.target===select || event.altKey || event.ctrlKey || event.metaKey) return;
    if(event.key==='ArrowRight' || event.key==='ArrowLeft'){
      event.preventDefault();
      showPage(number+(event.key==='ArrowRight'?1:-1));
    }
  });
  close.addEventListener('click',()=>viewer.close());
  viewer.addEventListener('close',()=>{image.removeAttribute('src');if(trigger)trigger.focus({preventScroll:true});});
})();
