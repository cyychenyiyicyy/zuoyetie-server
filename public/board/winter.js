// Static, data-independent geometry. Native HTML holds all text and controls.
// Cache the markup so that a board refresh never has to regenerate paths.
let valley, fir;
function randomSequence() {
  let seed = 1225;
  return () => ((seed = seed * 16807 % 2147483647) / 2147483647);
}
function pine(x, y, height, color) {
  return '<use href="#pine" transform="translate('+x+' '+y+') scale('+height/100+')" fill="'+color+'"/>';
}
function cabin(x, y, scale) {
  return '<use href="#cabin" transform="translate('+x+' '+y+') scale('+scale+')"/>';
}
export function winterValley() {
  if (valley) return valley;
  const random = randomSequence();
  let woods = '', sky = '';
  for (let i=0; i<160; ++i) {
    const x = ~~(random()*1440), y = ~~(random()*440);
    sky += i%14 ? '<circle cx="'+x+'" cy="'+y+'" r="'+(i%3*.45+.5)+'" fill="#e8f6ff" opacity=".65"/>'
      : '<use href="#spark" x="'+x+'" y="'+y+'" fill="#ffe6a5"/>';
  }
  for (let layer=0; layer<3; layer++) {
    const color = ['#4c7990','#305a73','#173e56'][layer];
    for (let i=0; i<97; i++) {
      const x = i*15;
      const base = 535 + 37*layer - Math.cos(x/130+layer)*22;
      woods += pine(x,base,40+random()*(65+layer*15),color);
    }
  }
  valley = `<svg viewBox="0 0 1440 820" class="winter-valley" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <path id="spark" d="M0 -8 Q1 -1 6 0 Q1 1 0 8 Q-1 1 -6 0 Q-1 -1 0 -8"/>
      <path id="pine" d="M0 -100 Q4 -78 13 -68 L6 -70 Q12 -56 20 -51 L10 -53 Q17 -38 25 -34 L13 -36 Q19 -22 33 -14 L3 -16 V0 H-3 V-16 L-33 -14 Q-19 -22 -13 -36 L-25 -34 Q-17 -38 -10 -53 L-20 -51 Q-12 -56 -6 -70 L-13 -68 Q-4 -78 0 -100"/>
      <linearGradient id="dusk" x2="0" y2="1"><stop stop-color="#0d223d"/><stop offset=".39" stop-color="#205071"/><stop offset=".65" stop-color="#8bafbe"/><stop offset=".8" stop-color="#ffcba1"/></linearGradient>
      <radialGradient id="aurora"><stop stop-color="#52d2c2" stop-opacity=".34"/><stop offset="1" stop-color="#42c8ba" stop-opacity="0"/></radialGradient>
      <radialGradient id="moonbeam"><stop stop-color="#fff3c5" stop-opacity=".24"/><stop offset="1" stop-color="#fff3c5" stop-opacity="0"/></radialGradient>
      <g id="cabin">
        <path d="M-55 0V-55L-12 -94H34L75 -52V0Z" fill="#522f32"/>
        <path d="M-12 -94H39L82 -50H29Z" fill="#cde4f4"/>
        <path d="M-63 -48L-12 -94L35 -48" stroke="#fff9ed" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M-23 -3V-38H-2V-3M-47 -40h15v20h-15zm55 0h15v20H8zm32 2h13v18H40zm18 0h12v18H58z" fill="#ffc16a"/>
        <circle cx="-13" cy="-60" r="8" fill="#ffdd89"/>
        <ellipse cx="-9" cy="-30" rx="87" ry="70" fill="url(#moonbeam)"/>
      </g>
    </defs>
    <rect width="1440" height="820" fill="url(#dusk)"/>
    <ellipse cx="620" cy="204" rx="740" ry="148" fill="url(#aurora)" transform="rotate(-16 620 204)"/>
    ${sky}
    <circle cx="1210" cy="135" r="120" fill="url(#moonbeam)"/>
    <path d="M1225 100a38 38 0 1 0 21 55a35 35 0 0 1 -21 -55" fill="#fff1cc"/>
    <path d="M0 450L174 328L356 476L457 405L810 542L1108 366L1206 427L1338 308L1440 391V645H0" fill="#51768f"/>
    <path d="M0 450L174 328L143 395L112 384L88 415L72 407ZM174 328L255 394L213 378L215 401ZM1108 366L1087 423L1064 406L1024 433ZM1206 427L1338 308L1309 386L1292 370L1251 410L1257 392ZM1338 308L1440 391L1393 370L1384 383Z" fill="#c4dce9"/>
    <path d="M0 463Q211 519 408 453T903 498T1440 423V650H0" fill="#527f94"/>
    ${woods}
    <path d="M0 563Q210 544 420 601Q720 628 1050 598Q1350 544 1440 556V820H0" fill="#a9cee1"/>
    ${cabin(88,568,.5)+cabin(184,589,.77)+cabin(1270,581,.83)+cabin(1360,565,.48)}
    ${pine(24,644,238,'#12344b')+pine(119,637,128,'#17435b')+pine(246,634,102,'#20546b')+pine(1412,643,257,'#12344b')+pine(1340,619,153,'#19445b')+pine(1194,625,104,'#245064')}
    <path d="M0 610 Q218 554 576 648T1440 585V820H0" fill="#deedf7"/>
    <path d="M0 627Q320 711 766 653T1440 646V820H0" fill="#f3f8fc"/>
    <path d="M0 666Q162 713 552 685T1440 731V820H0" fill="#e4f0f7"/>
  </svg>`;
  return valley;
}

export function winterScene() {
  if (fir) return fir;
  const random = randomSequence();
  let branches = '', garlands = '';
  for (let i=6; i>0; --i) {
    const span=34+i*50, base=77+82*i, tip=Math.max(30,base-222);
    branches += '<path d="M0 '+tip+' L'+span+' '+base+' Q0 '+(base+80)+' '+(-span)+' '+base+'Z" fill="#093936"/>';
    for (const side of [-1,1]) {
      branches += '<g transform="translate(0 '+base+') scale('+side+' 1)">';
      for(let k=0;k<9;k++){
        const x=Math.round(span*(1-k*.085)), y=-k*(base-tip)/12;
        const tone=['#125749','#166450','#0f4c42'][k%3];
        branches += '<path d="M-1 '+(tip-base)+' Q'+(x*.55)+' '+(y+24)+' '+x+' '+(y-12)+
          ' q-9 18 -30 24 l9 3 q-32 17 -58 5 l7 7 Q42 '+(y+47)+' -1 '+(y+24)+'Z" fill="'+tone+'"/>';
        if(k%3===0) branches += '<path d="M'+(x-68)+' '+(y-4)+' q36 10 74 -13 q-15 26 -40 24 l5 4 q-21 3 -39 -15" fill="#c6ece1"/>';
      }
      branches += '</g>';
    }
    const n=4+i*3;
    let wire = '';
    let lastOrnament=-3;
    for(let j=0;j<=n;j++){
      const t=j/n, x=Math.round((2*t-1)*span*.91), y=Math.round(base-44+152*t*(1-t)+12*Math.sin(5*t+i));
      wire += (j?'L':'M')+x+' '+y;
      garlands += '<use href="#light" x="'+x+'" y="'+y+'"/>';
      if(j>0 && j<n && random()<.26 && j-lastOrnament>=3) { lastOrnament=j; garlands += '<use href="#ornament" x="'+x+'" y="'+y+'"/>';
      }
    }
    garlands += '<path d="'+wire+'" fill="none" stroke="#f9cb73" stroke-width="1.5"/>';
  }
  fir = `<svg class="winter-scene" aria-hidden="true" viewBox="-360 0 720 660" preserveAspectRatio="xMidYMid meet">
    <defs>
      <radialGradient id="red" cx=".34" cy=".23" r=".8"><stop stop-color="#ffb493"/><stop offset=".38" stop-color="#e53839"/><stop offset="1" stop-color="#88152b"/></radialGradient>
      <radialGradient id="gold"><stop stop-color="#ffd368" stop-opacity=".7"/><stop offset="1" stop-color="#ffad38" stop-opacity="0"/></radialGradient>
      <g id="light"><circle r="14" fill="url(#gold)"/><circle r="3.6" fill="#fff7c5"/></g>
      <g id="ornament"><path d="M0 0V17" stroke="#ffda83" stroke-width="1.5"/><circle cy="26" r="11" fill="url(#red)"/><circle cx="-4" cy="21" r="2" fill="#ffeace"/></g>
    </defs>
    <ellipse cy="626" rx="274" ry="20" fill="#23506a" opacity=".13"/>
    <path d="M-24 552h48v73h-48z" fill="#673d2f"/>
    ${branches}${garlands}
    <g transform="translate(0 11) scale(.78)">
    <circle cy="49" r="60" fill="url(#gold)"/>
    <path d="M0 4L13 33L45 37L21 59L27 91L0 75L-27 91L-21 59L-45 37L-13 33Z" stroke="#fff2b2" stroke-width="2" fill="#ffda6b"/>
    <path d="M0 47V4L13 33ZM0 47L45 37L21 59ZM0 47L27 91L0 75ZM0 47L-27 91L-21 59ZM0 47L-45 37L-13 33Z" fill="#e59528"/></g>
  </svg>`;
  return fir;
}
