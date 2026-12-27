(()=>{
  const button=document.getElementById('theme');
  button.onclick=()=>{
    const dark=document.documentElement.classList.toggle('dark');
    button.title=dark?'Switch to light mode':'Switch to dark mode';
    button.setAttribute('aria-label',button.title);
  };
})();
