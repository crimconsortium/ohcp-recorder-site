(()=>{
  const button=document.getElementById('theme');
  button.onclick=()=>{
    const dark=document.documentElement.classList.toggle('dark');
    button.title=dark?'Switch to light mode':'Switch to dark mode';
    button.setAttribute('aria-label',button.title);
  };
  const title=document.getElementById('q');
  if(title){
    const accent=()=>{
      if(title.childElementCount||!title.textContent.endsWith('?'))return;
      const raw=title.textContent;
      const phrase=['academic pursuits?','the research you pursue?','several lines of research?',
        'the most pride?','held up to criticism','anything differently?','young scholars',
        'mentoring philosophy?','the state of criminology','What questions','anything else',
        'criminology?'].find(s=>raw.includes(s));
      if(!phrase)return;
      const index=raw.indexOf(phrase);
      const em=document.createElement('em');
      em.textContent=phrase;
      title.replaceChildren(raw.slice(0,index),em,raw.slice(index+phrase.length));
    };
    new MutationObserver(accent).observe(title,{childList:true});
    accent();
  }
})();
