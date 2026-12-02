// Studio helper: empty-panel slots open that panel's editor, and a strip counts illustrated and reviewed panels.
const host=document.getElementById('panels');
if(host){
  const strip=document.createElement('p');strip.className='pm-progress';strip.setAttribute('role','status');
  host.parentNode.insertBefore(strip,host);
  const assist=document.createElement('div');assist.className='pm-assist';assist.hidden=true;
  assist.innerHTML='<button type="button" class="button ghost" id="pmSuggest">Suggest scenes and cast</button><p class="hint">Rule-based and editable: groups paragraphs by time and place words (dawn, street, room...) and lists capitalized names that appear in 2 or more paragraphs. It does not read for meaning, so it misses pronouns, nicknames and one-off characters. Every line links to the source paragraph.</p>';
  host.parentNode.insertBefore(assist,host);
  assist.querySelector('button').addEventListener('click',()=>document.getElementById('deriveBtn')?.click());
  host.addEventListener('click',e=>{const b=e.target.closest('[data-edit-slot]');if(b)host.querySelector(`[data-edit="${b.dataset.editSlot}"]`)?.click();});
  let busy=false;
  const run=()=>{
    if(busy)return;busy=true;
    const panels=[...host.querySelectorAll('.comic-panel')];
    let art=0,done=0;
    panels.forEach(p=>{
      const box=p.querySelector('.panel-art');if(!box)return;
      if(box.querySelector('img'))art++;
      if(!/needs review/i.test(p.textContent))done++;
    });
    strip.hidden=!panels.length;assist.hidden=!panels.length;
    strip.textContent=panels.length?`${panels.length} panels: ${art} with an image, ${done} reviewed. Panels are the source text split by paragraph, in order.`:'';
    busy=false;
  };
  new MutationObserver(()=>queueMicrotask(run)).observe(host,{childList:true,subtree:true,characterData:true});
  run();
}
