import { newTicTacToe, playCell, makeTicTacToeView, paintTicTacToe } from './tic-tac-toe.js';
import { newShootout, resolveShootout, makeShootoutView, paintShootout, paintAttempts } from './shootout.js';
import { attachPenaltyChallenge } from './penalty-challenge-view.js';
import { showAvatarPreview } from './avatar-3d/dialog.js';
import { paintTournamentScreen } from './tournament-view.js';
import { drawPitch, pitchBounds } from './pitch-render.js';
import { PHYSICS, fieldMode, kickoff, stepMatch, actionDirection, canKick } from './physics.js';
import { createMatchTransport } from './match-transport.js';
import { playMatchSound, setMatchAudio } from './match-audio.js';
import { createMatchConfig, MATCH_FORMATS, MATCH_TIMES, SOLO_MATCH_TIMES, TEAM_SIZES } from './match-contract.js';
import { driveSoloPlayers, fillBotSlots, footballMatchEnded, soloRoster } from './solo-match.js';
import { DIVISIONS, shuffled } from './solo-season.js';
import { createSoloSeasonView } from './solo-season-view.js';
import { createControlSettings } from './control-settings.js';
import { startSocial } from './social.js';
import { activeLineup, humanResult, rulesSignature, sameLineup } from './human-result.js';
import { mountRanking } from './ranking-view.js';
import { menuIcon } from './menu-icons.js';
import { courtQueue, rotateCourt } from './king-court.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import { getAuth, signInWithCustomToken, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { getDatabase, ref, push, set, update, onValue, runTransaction, onDisconnect, remove, get, query, orderByChild, equalTo } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js';
import { signInWithEmailAndPassword } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';

const app=initializeApp({apiKey:'AIzaSyBBrIiwL2sUVEPc8YBzdkJxPVyVVC5QN1M',authDomain:'brdepre.firebaseapp.com',databaseURL:'https://brdepre-default-rtdb.firebaseio.com',projectId:'brdepre',storageBucket:'brdepre.firebasestorage.app',messagingSenderId:'1077826896098',appId:'1:1077826896098:web:abe2b07a280a4852649ebb'}),auth=getAuth(app),db=getDatabase(app);
const host=location.origin,root=document.querySelector('#lobby'),isNativeWebView=Boolean(window.ReactNativeWebView);let me=null,rooms={},selectedTeam=null,roomId=null,roomData=null,stopRoom=null,stopRooms=null,raf=0,last=0,axis={x:0,y:0},score=[0,0],endsAt=0,coin=null,actorNodes=new Map(),cameraScale=1,cameraX=0,cameraY=0,seenGoalEventId=null,goalBannerTimer=null, connectionState="connecting", browserLoginChosen=false,nativeIdentityTimedOut=false,identityAttempts=0,identityRetryTimer=null,identityTimeoutTimer=null,loginPromise=null,appearanceSyncPending=false;
const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Diagnóstico temporário da ponte de autenticação, sem registrar tokens.
function authDiagnostic(stage,details={}){const allowed=['attempt','native','hasToken','playerPresent','status','apiError','hasCustomToken','authenticated','errorCode','errorType','roomCount','hasRoomId','uidMatches','webviewReady'];const safe=Object.fromEntries(Object.entries(details).filter(([key,value])=>allowed.includes(key)&&(typeof value==='boolean'||typeof value==='number'||typeof value==='string')).map(([key,value])=>[key,typeof value==='string'?value.slice(0,80):value]));console.info(`[ADMBallAuth][Web] ${stage}`,safe);try{if(isNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify({type:'ADMBALL_AUTH_LOG',stage,details:safe}))}catch{}}
function shieldMarkup(player,className='crest-mark'){
  const shield=player?.shield;
  if(shield?.url&&/^https:\/\//i.test(shield.url))return `<img class="${className}" src="${esc(shield.url)}" alt="Escudo de ${esc(player.teamName||player.name||'jogador')}" loading="lazy">`;
  if(shield?.config)return crestSvgMarkup(shield.config,shield.initials,className);
  return `<span class="${className} crest-initial" aria-hidden="true">${esc((player?.name||'J').trim().slice(0,1).toUpperCase())}</span>`;
}
let crestSvgSequence=0;
const crestShapes={ogival:'M18 13Q90 2 162 13L158 91Q153 136 90 180 27 136 22 91Z',french:'M24 17L156 17L156 91Q153 137 90 177 27 137 24 91Z',circle:'M90 15A75 75 0 0 1 90 165A75 75 0 0 1 90 15Z',round:'M90 15A75 75 0 0 1 90 165A75 75 0 0 1 90 15Z',diamond:'M90 10L164 90L90 174L16 90Z',retro:'M22 21Q90 39 158 21L154 98Q148 142 90 178 32 142 26 98Z',crown:'M22 34L52 17L90 31L128 17L158 34L154 99Q146 144 90 178 34 144 26 99Z',hexagon:'M48 12L132 12L164 48L152 133L90 178L28 133L16 48Z',spanish:'M21 14L159 14L153 97Q147 142 90 178 33 142 27 97Z',square:'M24 16L156 16L156 134L90 178L24 134Z',pennant:'M22 16L158 16L145 102L90 178L35 102Z',oval:'M90 12C132 12 161 43 161 88C161 131 132 174 90 180C48 174 19 131 19 88C19 43 48 12 90 12Z',winged:'M18 31L48 20L68 31L90 20L112 31L132 20L162 31L154 104Q147 146 90 178 33 146 26 104Z',english:'M19 17Q90 5 161 17L158 96Q154 144 90 179 26 144 22 96Z',fortress:'M24 17H156V112Q148 151 90 179 32 151 24 112Z',portuguese:'M22 17Q90 8 158 17L154 98C151 143 122 173 90 179 58 173 29 143 26 98Z',scalloped:'M22 20Q90 6 158 20L151 50L160 67L153 84L158 103Q148 147 90 179 32 147 22 103L27 84L20 67L29 50Z'};
function crestSvgMarkup(c={},initials='FC',className='crest-mark'){
  const key=++crestSvgSequence,maskId=`crest-mask-${key}`,sheenId=`crest-sheen-${key}`,clean=(v,d)=>/^#[0-9a-f]{3,8}$/i.test(v||'')?v:d,primary=clean(c.colorPrimary,'#10B981'),secondary=clean(c.colorSecondary,'#087E8B'),tertiary=clean(c.colorTertiary,'#F2C94C'),border=clean(c.colorBorder,'#F4C84A'),iconColor=clean(c.colorIcon,'#FFFFFF'),textColor=clean(c.colorText,'#08182D'),shape=crestShapes[c.shape]?c.shape:'ogival',d=crestShapes[shape],pattern=c.pattern||'v-stripes',initialsText=esc(String(c.abbrText||initials||'FC').slice(0,4).toUpperCase());
  let paint='';
  if(pattern==='v-stripes')paint='<rect x="50" width="26" height="194" fill="'+secondary+'"/><rect x="104" width="26" height="194" fill="'+secondary+'"/>';
  else if(pattern==='h-stripes')paint='<rect y="53" width="180" height="24" fill="'+secondary+'"/><rect y="111" width="180" height="24" fill="'+secondary+'"/>';
  else if(pattern==='diagonal')paint='<path d="M-20 45 5 20 200 145 175 170Z" fill="'+secondary+'"/>';
  else if(pattern==='diagonal_inv')paint='<path d="M175 20 200 45 5 170-20 145Z" fill="'+secondary+'"/>';
  else if(pattern==='halves')paint='<rect x="90" width="90" height="194" fill="'+secondary+'"/>';
  else if(pattern==='quarters')paint='<rect x="90" width="90" height="97" fill="'+secondary+'"/><rect y="97" width="90" height="97" fill="'+secondary+'"/>';
  else if(pattern==='chevron')paint='<path d="M0 48 90 105 180 48V80L90 138 0 80Z" fill="'+secondary+'"/>';
  else if(pattern==='cross')paint='<rect x="76" width="28" height="194" fill="'+secondary+'"/><rect y="72" width="180" height="28" fill="'+secondary+'"/>';
  else if(pattern==='circle_target')paint='<circle cx="90" cy="78" r="54" fill="none" stroke="'+secondary+'" stroke-width="18"/><circle cx="90" cy="78" r="24" fill="'+secondary+'"/>';
  else if(pattern==='pinstripes')paint=[31,49,67,113,131,149].map(x=>`<rect x="${x}" width="7" height="194" fill="${secondary}"/>`).join('');
  else if(pattern==='hoops')paint=[34,70,106,142].map(y=>`<rect y="${y}" width="180" height="13" fill="${secondary}"/>`).join('');
  else if(pattern==='tricolor')paint='<rect width="60" height="194" fill="'+secondary+'"/><rect x="120" width="60" height="194" fill="'+tertiary+'"/>';
  else if(pattern==='checkerboard')paint=[0,45,90,135].flatMap(x=>[0,45,90,135].filter(y=>((x+y)/45)%2===0).map(y=>`<rect x="${x}" y="${y}" width="45" height="45" fill="${secondary}"/>`)).join('');
  else if(pattern==='sash')paint='<path d="M-15 30 10 12 195 154 170 174Z" fill="'+secondary+'" stroke="'+tertiary+'" stroke-width="5"/>';
  else if(pattern==='central')paint='<rect x="69" width="42" height="194" fill="'+secondary+'"/><path d="M0 0H180V22H0Z" fill="'+tertiary+'" opacity=".7"/>';
  else if(pattern==='quarters-alt')paint='<rect width="90" height="97" fill="'+secondary+'"/><rect x="90" y="97" width="90" height="97" fill="'+secondary+'"/><path d="M0 0 180 194M180 0 0 194" stroke="'+tertiary+'" stroke-width="5"/>';
  const symbols={soccer:'<circle cx="90" cy="76" r="20" fill="none" stroke="'+iconColor+'" stroke-width="4"/><path d="m90 63 8 6-3 9h-10l-3-9Zm-8 6-8-2-5 8 7 7 8-4m16-9 8-2 5 8-7 7-8-4m-25 9 3 10h14l3-10" fill="'+iconColor+'" stroke="'+iconColor+'" stroke-width="2" stroke-linejoin="round"/>',trophy:'<path d="M64 47h52v20q0 28-26 32-26-4-26-32Zm0 8H48v10q0 22 26 24m42-34h16v10q0 22-26 24M80 101v14m20-14v14M73 116h34v8H73Z" fill="none" stroke="'+iconColor+'" stroke-width="6" stroke-linejoin="round"/>',crown:'<path d="m49 65 9 38h64l9-38-22 16-19-29-19 29Zm9 46h64" fill="none" stroke="'+iconColor+'" stroke-width="7" stroke-linejoin="round"/>', 'lightning-bolt':'<path d="M100 43 65 86h24l-9 39 37-49H92Z" fill="'+iconColor+'"/>',fire:'<path d="M91 42q6 20-7 32-7-11-6-19-26 24-20 49 4 22 32 25 34-4 33-36-1-20-23-41 2 17-9 26 2-22-10-36Z" fill="'+iconColor+'"/>',star:'<path d="m90 43 12 25 28 4-20 19 5 28-25-13-25 13 5-28-20-19 28-4Z" fill="'+iconColor+'"/>', anchor:'<circle cx="90" cy="51" r="9" fill="none" stroke="'+iconColor+'" stroke-width="6"/><path d="M90 60v58M70 76H50q0 38 40 38t40-38h-20M78 70l12 12 12-12" fill="none" stroke="'+iconColor+'" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"', 'shield-star':'<path d="m90 44 9 18 20 3-15 14 4 20-18-10-18 10 4-20-15-14 20-3Z" fill="'+iconColor+'"/>',whistle:'<path d="M55 67h48q24 0 24 21t-24 21H68q-18 0-18-18V81q0-14 5-14Zm48 0V54h25v22h-25" fill="none" stroke="'+iconColor+'" stroke-width="7" stroke-linejoin="round"/>', 'flag-checkered':'<path d="M66 45v77m2-71h50l-8 14 8 14H68" fill="none" stroke="'+iconColor+'" stroke-width="6" stroke-linejoin="round"/><path d="M74 51h16v13H74Zm16 13h17v13H90Z" fill="'+iconColor+'"/>',feather:'<path d="M125 45q-61 5-65 61-1 16 8 25 7-25 31-36l-20 27q30-6 42-38 8-22 4-39ZM63 128l29-37" fill="none" stroke="'+iconColor+'" stroke-width="6" stroke-linecap="round"/>',swords:'<path d="m59 47 63 63m-47-63 47 63M52 54l14-14m-8 24-14 14m74 22 14 14m-6-25 14-14" fill="none" stroke="'+iconColor+'" stroke-width="6" stroke-linecap="round"/>',gem:'<path d="m61 60 16-17h27l16 17-30 52Zm0 0h59M77 43l13 69 14-69" fill="none" stroke="'+iconColor+'" stroke-width="5" stroke-linejoin="round"/>',water:'<path d="M48 68q14-15 28 0t28 0 28 0M48 88q14-15 28 0t28 0 28 0M48 108q14-15 28 0t28 0 28 0" fill="none" stroke="'+iconColor+'" stroke-width="6" stroke-linecap="round"/>',medal:'<circle cx="90" cy="75" r="23" fill="none" stroke="'+iconColor+'" stroke-width="6"/><path d="m72 95-8 31 26-13 26 13-8-31" fill="'+iconColor+'"/>',bullseye:'<circle cx="90" cy="78" r="34" fill="none" stroke="'+iconColor+'" stroke-width="7"/><circle cx="90" cy="78" r="16" fill="none" stroke="'+iconColor+'" stroke-width="7"/><circle cx="90" cy="78" r="5" fill="'+iconColor+'"/>',boxing:'<path d="M70 59q0-12 12-12h25q14 0 14 14v27q0 22-24 22H72q-17 0-17-17V73q0-14 15-14Zm0 20h29v17H70Zm-5-20v-9m54 32h10" fill="none" stroke="'+iconColor+'" stroke-width="7" stroke-linejoin="round"/>'};
  const extraSymbols={bird:'<path d="M48 91q21-9 40-2 15-26 45-22-12 10-14 22 13 11 24 10-16 17-38 6-20 17-42 11l18-14q-17-1-33-11Z" fill="'+iconColor+'"/><path d="m133 88 18 6-17 5" fill="'+iconColor+'"/>',owl:'<path d="M54 117V72l17-22 19 15 19-15 17 22v45q-36 24-72 0Z" fill="none" stroke="'+iconColor+'" stroke-width="7" stroke-linejoin="round"/><circle cx="75" cy="83" r="9" fill="none" stroke="'+iconColor+'" stroke-width="5"/><circle cx="105" cy="83" r="9" fill="none" stroke="'+iconColor+'" stroke-width="5"/><path d="m90 91-7 12h14Z" fill="'+iconColor+'"/>','dog-side':'<path d="M54 63q19-20 51-10l17 14 13-2 7 19-12 11q-3 25-26 27H69q-14-10-12-34L47 78Z" fill="none" stroke="'+iconColor+'" stroke-width="7" stroke-linejoin="round"/><circle cx="104" cy="79" r="4" fill="'+iconColor+'"/><path d="m122 94 17-5" stroke="'+iconColor+'" stroke-width="5" stroke-linecap="round"/>',cat:'<path d="m55 67 4-23 25 15q10-3 20 0l24-15 4 23v38q-8 22-38 22t-39-22Z" fill="none" stroke="'+iconColor+'" stroke-width="7" stroke-linejoin="round"/><circle cx="77" cy="88" r="4" fill="'+iconColor+'"/><circle cx="104" cy="88" r="4" fill="'+iconColor+'"/><path d="m85 100 7 6 7-6M61 102l18 3m32-3-18 3" fill="none" stroke="'+iconColor+'" stroke-width="4" stroke-linecap="round"/>','horse-variant':'<path d="M57 119V62l23-20 37 13 10 21-9 15v31q-26 11-61-3Z" fill="none" stroke="'+iconColor+'" stroke-width="7" stroke-linejoin="round"/><path d="m60 63-15-15 28 9m37 7v1" fill="none" stroke="'+iconColor+'" stroke-width="6" stroke-linecap="round"/>',snake:'<path d="M59 118q-17-20 3-34t40 0q24 17 9 30t-43-3q-14-12-1-24 13-8 26 2 10 9 1 16" fill="none" stroke="'+iconColor+'" stroke-width="8" stroke-linecap="round"/><circle cx="113" cy="110" r="4" fill="'+iconColor+'"/>',dragon:'<path d="M53 119q17-17 12-35l20 7 12-26 11 22 25-4-15 19 9 22-25-9q-22 14-49 4Zm43-54-2-18 14 13m-46 36L43 88l18 1" fill="'+iconColor+'"/>',rocket:'<path d="M91 43q30 19 31 49l-23 25-31-5-5-31q8-24 28-38Z" fill="none" stroke="'+iconColor+'" stroke-width="6" stroke-linejoin="round"/><circle cx="91" cy="76" r="8" fill="none" stroke="'+iconColor+'" stroke-width="5"/><path d="m67 94-18 9 17 4m44-3 16 14 3-22m-36 10-8 29 13-10 12 10-5-27" fill="'+iconColor+'"/>','soccer-field':'<rect x="49" y="45" width="82" height="66" rx="3" fill="none" stroke="'+iconColor+'" stroke-width="6"/><path d="M90 46v64m0-44a11 11 0 1 0 0 22 11 11 0 1 0 0-22M49 62h15v32H49m82-32h-15v32h15" fill="none" stroke="'+iconColor+'" stroke-width="4"/>','football-helmet':'<path d="M53 96q0-44 39-48 34 2 39 36l-11 25H80q-27 0-27-13Z" fill="none" stroke="'+iconColor+'" stroke-width="7" stroke-linejoin="round"/><path d="M83 95h45q-5 24-31 26H80m7-53v27m0 0h35" fill="none" stroke="'+iconColor+'" stroke-width="6" stroke-linecap="round"/>','shield-crown':'<path d="m52 51 18 15 20-23 20 23 18-15-7 46q-10 30-31 40-21-10-31-40Z" fill="none" stroke="'+iconColor+'" stroke-width="7" stroke-linejoin="round"/>','paw':'<ellipse cx="90" cy="100" rx="24" ry="19" fill="'+iconColor+'"/><ellipse cx="60" cy="70" rx="9" ry="13" fill="'+iconColor+'"/><ellipse cx="81" cy="59" rx="9" ry="13" fill="'+iconColor+'"/><ellipse cx="103" cy="59" rx="9" ry="13" fill="'+iconColor+'"/><ellipse cx="123" cy="70" rx="9" ry="13" fill="'+iconColor+'"/>','skull':'<path d="M55 81q0-36 35-36t35 36q0 20-16 29v15H71v-15Q55 101 55 81Z" fill="none" stroke="'+iconColor+'" stroke-width="7"/><circle cx="76" cy="82" r="8" fill="'+iconColor+'"/><circle cx="104" cy="82" r="8" fill="'+iconColor+'"/><path d="m90 91-6 11h12Zm-10 23v11m20-11v11" fill="none" stroke="'+iconColor+'" stroke-width="5" stroke-linecap="round"/>','shoe-cleat':'<path d="M61 54q18 19 41 17l23 18q11 9 6 22-31 16-77 4-11-3-9-13l15-12Z" fill="none" stroke="'+iconColor+'" stroke-width="7" stroke-linejoin="round"/><path d="m78 72 20 12m-31-3 20 12m-28 29-5 10m25-8-2 10m24-8 2 10" stroke="'+iconColor+'" stroke-width="5" stroke-linecap="round"/>'};
  const iconAliases={ball:'soccer',bolt:'lightning-bolt',shield:'shield-star',boot:'shoe-cleat',flag:'flag-checkered',eagle:'feather',lion:'cat',wolf:'dog-side',bull:'bullseye',phoenix:'fire',laurel:'medal',goal:'soccer-field',captain:'shield-crown'},icon=iconAliases[c.selectedIcon]||c.selectedIcon||'soccer',iconMarkup=symbols[icon]||extraSymbols[icon]||`<text x="90" y="90" text-anchor="middle" dominant-baseline="middle" fill="${iconColor}" font-size="43" font-weight="900">${esc(String(icon).slice(0,1).toUpperCase())}</text>`;
  const bw=c.borderStyle==='fine'?4:['metal','stitched'].includes(c.borderStyle)?9:7,sheen=c.finish==='matte'?.04:c.finish==='satin'?.14:.28,scale=c.iconScale==='small'?.78:c.iconScale==='large'?1.18:1,iconTransform=`translate(90 77) scale(${scale}) translate(-90 -77)`,backing=c.iconBacking==='ribbon'?`<path d="M47 61 72 67 68 114 90 102 112 114 108 67 133 61 126 101Q90 123 54 101Z" fill="${border}" stroke="#fff" stroke-opacity=".8" stroke-width="2"/>`:c.iconBacking==='none'?'':`<circle cx="90" cy="77" r="34" fill="#071526" fill-opacity=".63" stroke="#fff" stroke-opacity=".36" stroke-width="1.5"/>`;
  const ornaments={stars:`<g fill="${iconColor}"><path d="m42 65 3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Zm96 0 3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z"/></g>`,bolts:`<path d="M39 59h12l-6 14h8L37 91l4-14h-7Zm102 0h-12l6 14h-8l16 18-4-14h7Z" fill="${iconColor}"/>`,laurel:`<path d="M45 111Q30 94 36 60q6 22 13 27-6 11-4 24Zm90 0q15-17 9-51-6 22-13 27 6 11 4 24Z" fill="${iconColor}"/>`,wings:`<path d="m53 65-16-8 8 15-14-2 16 12m80-17 16-8-8 15 14-2-16 12" fill="none" stroke="${iconColor}" stroke-width="4" stroke-linecap="round"/>`};
  const ornament=c.ornament&&c.ornament!=='none'?ornaments[c.ornament]||'':'';
  const abbrMarkup=c.showAbbr===false?'':`<path d="M40 132H140V158Q90 165 40 158Z" fill="${border}" stroke="#fff" stroke-width="1.5"/><text x="90" y="153" text-anchor="middle" fill="${textColor}" font-size="${initialsText.length>3?13:17}" font-family="sans-serif" font-weight="900" letter-spacing="1">${initialsText}</text>`;
  return `<svg class="${className} crest-config" viewBox="0 0 180 194" role="img" aria-label="Escudo de ${esc(c.abbrText||initials||'jogador')}"><defs><clipPath id="${maskId}"><path d="${d}"/></clipPath><linearGradient id="${sheenId}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity="${sheen}"/><stop offset=".48" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#06142f" stop-opacity="${sheen*.72}"/></linearGradient></defs><path d="${d}" fill="#06172c" transform="translate(0 5)"/><g clip-path="url(#${maskId})"><rect width="180" height="194" fill="${primary}"/>${paint}<rect width="180" height="194" fill="url(#${sheenId})"/></g>${ornament}<path d="${d}" fill="none" stroke="${border}" stroke-width="${bw}"/>${c.borderStyle==='double'?`<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.6" transform="translate(90 97) scale(.91) translate(-90 -97)"/>`:''}${c.borderStyle==='stitched'?`<path d="${d}" fill="none" stroke="#fff" stroke-width="1.7" stroke-dasharray="3 4" transform="translate(90 97) scale(.93) translate(-90 -97)"/>`:''}${c.finish==='metallic'?`<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2" transform="translate(0 -2)"/>`:''}<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.5" transform="translate(0 -2)"/>${backing}<g transform="${iconTransform}">${iconMarkup}</g>${abbrMarkup}</svg>`;
}
function avatarImageUrl(player){const svg=player?.avatarSvg;if(typeof svg!=='string'||!svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 320">')||/<script|foreignObject|on\w+\s*=|(?:href|src)\s*=/i.test(svg))return '';return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
function hasSelectedShield(player){const shield=player?.shield;return Boolean((shield?.url&&/^https:\/\//i.test(shield.url))||shield?.config)}
function playerIdentityMarkup(player,className){const avatar=avatarImageUrl(player),hasCrest=hasSelectedShield(player),crest=hasCrest?shieldMarkup(player,'identity-crest'):'';if(avatar&&hasCrest)return `<span class="player-identity ${className} identity-combined"><img class="player-avatar-image" src="${avatar}" alt="Avatar de ${esc(player?.name||'jogador')}" loading="lazy"><span class="identity-shield">${crest}</span></span>`;if(avatar)return `<span class="player-identity ${className} identity-avatar-only"><img class="player-avatar-image" src="${avatar}" alt="Avatar de ${esc(player?.name||'jogador')}" loading="lazy"></span>`;if(hasCrest)return `<span class="player-identity ${className} identity-only-crest">${crest}</span>`;return `<span class="player-identity ${className} identity-empty" role="img" aria-label="Avatar e escudo não configurados para ${esc(player?.name||'jogador')}"><span>${esc((player?.name||'J').trim().slice(0,1).toUpperCase())}</span></span>`}
function identify(p){if(!p?.uid)return;me={uid:p.uid,name:p.name||'Jogador',teamName:p.teamName||'Time sem nome',shield:p.shield||null,avatarSvg:p.avatarSvg||null,pushSupported:p.pushSupported===true,isAdmin:p.isAdmin===true};render()}
function clearIdentityWait(){clearTimeout(identityRetryTimer);clearTimeout(identityTimeoutTimer);identityRetryTimer=null;identityTimeoutTimer=null;nativeIdentityTimedOut=false}
function requestAppIdentity(){if(!isNativeWebView||me||browserLoginChosen)return;identityAttempts+=1;authDiagnostic('identity_request_sent',{attempt:identityAttempts,native:true});try{window.ReactNativeWebView.postMessage(JSON.stringify({type:'ADMBALL_REQUEST_IDENTITY'}))}catch(error){authDiagnostic('identity_request_post_failed',{errorCode:error?.name||'unknown'})}if(identityAttempts<4){identityRetryTimer=setTimeout(requestAppIdentity,1400)}else{identityTimeoutTimer=setTimeout(()=>{if(!me&&!browserLoginChosen){authDiagnostic('identity_wait_timeout',{attempt:identityAttempts});nativeIdentityTimedOut=true;root.dataset.error='O app não respondeu com sua sessão. Tente reabrir o jogo ou entre com email e senha.';render()}},1800)}}
const receiveIdentity=async e=>{let d=e.data;try{if(typeof d==='string')d=JSON.parse(d)}catch{return}if(d?.type==='ADMBALL_APP_IDENTITY_ERROR'&&!browserLoginChosen){authDiagnostic('app_identity_error',{errorCode:d.code||'unknown'});clearIdentityWait();nativeIdentityTimedOut=true;root.dataset.error='O app não conseguiu enviar sua sessão. Tente reabrir o jogo ou entre com email e senha.';render();return}if(d?.type==='ADMBALL_APP_IDENTITY'&&!browserLoginChosen){authDiagnostic('app_identity_received',{hasToken:Boolean(d.idToken),playerPresent:Boolean(d.player?.uid)});clearIdentityWait();if(d.idToken){identify(d.player);await login(d.idToken)}else if(auth.currentUser?.uid===d.player?.uid){authDiagnostic('web_session_reused',{authenticated:true});await restoreBrowserSession(auth.currentUser)}else{authDiagnostic('app_identity_missing_token',{hasToken:false,playerPresent:Boolean(d.player?.uid)});identify(d.player);nativeIdentityTimedOut=true;connectionState='error';root.dataset.error='O app não enviou uma sessão válida. Você pode entrar com email e senha.';render()}}};window.addEventListener('message',receiveIdentity);document.addEventListener('message',receiveIdentity);
async function login(token){if(loginPromise){authDiagnostic('web_login_coalesced');return loginPromise}if(auth.currentUser?.uid===me?.uid){authDiagnostic('web_session_reused',{authenticated:true});if(connectionState!=='ready')subscribeRooms();return}authDiagnostic('custom_token_exchange_started',{hasToken:Boolean(token)});const pending=(async()=>{connectionState='connecting';render();const response=await fetch('/api/admball-token',{method:'POST',headers:{Authorization:`Bearer ${token}`}});const payload=await response.json().catch(()=>({}));authDiagnostic('custom_token_exchange_response',{status:response.status,apiError:payload.error||'none',hasCustomToken:Boolean(payload.customToken)});if(!response.ok){const messages={missing_token:'O app não enviou a sessão. Feche e abra o jogo novamente.',unauthorized:'O servidor não recebeu a sessão do app. Tente reabrir o jogo.',token_expired:'Sua sessão expirou. Saia e entre novamente no app.',invalid_token:'A sessão do app é inválida. Saia e entre novamente no app.',auth_unavailable:'O serviço de autenticação está indisponível. Tente novamente em instantes.',token_service_unavailable:'O servidor não conseguiu preparar o acesso ao jogo.'};const error=new Error(messages[payload.error]||`O servidor recusou o acesso (${response.status}).`);error.code=payload.error||`http_${response.status}`;throw error}if(!payload.customToken){const error=new Error('O servidor não retornou o token de acesso ao jogo.');error.code='custom_token_missing';throw error}await signInWithCustomToken(auth,payload.customToken);authDiagnostic('web_firebase_signin_success',{authenticated:true});subscribeRooms()})();loginPromise=pending;try{await pending}catch(error){authDiagnostic('web_login_failed',{errorCode:error?.code||'unknown',errorType:error?.name||'Error'});connectionState='error';root.dataset.error='Não foi possível autenticar no jogo. '+error.message;render()}finally{loginPromise=null}}
let social = null;

async function subscribeRooms() {
  stopRooms?.();
  stopRooms = null;
  const uid = me?.uid;
  if (!uid) return;
  try {
    const admin = await get(ref(db, 'users/' + uid + '/isAdmin'));
    if (me?.uid === uid) me.isAdmin = admin.val() === true;
  } catch {
    if (me?.uid === uid) me.isAdmin = false;
  }
  if (me?.uid !== uid || auth.currentUser?.uid !== uid) return;
  if (!duelMode && social?.uid !== uid) {
    social?.stop();
    social = startSocial(db, me, refreshSocialControls);
  }
  watchTournaments();

  const snapshots = {};
  const statuses = ['waiting', 'playing', 'finished'];
  const subscriptions = statuses.map(status => {
    const base = ref(db, 'admball/rooms');
    const constraints = [orderByChild('status'), equalTo(status)];
    return onValue(query(base, ...constraints), snapshot => {
      if (me?.uid !== uid) return;
      snapshots[status] = snapshot.val() || {};
      rooms = Object.assign({}, ...statuses.map(roomStatus => snapshots[roomStatus]));
      if (snapshots.waiting && snapshots.playing) {
        connectionState = 'ready';
        root.dataset.error = '';
      }
      if (!roomId && tournamentView !== 'list') render();
    }, () => {
      if (me?.uid !== uid || status === 'finished') return;
      connectionState = 'error';
      root.dataset.error = 'Não foi possível carregar as salas. Confira as regras do Firebase.';
      if (!roomId) render();
    });
  });
  stopRooms = () => subscriptions.forEach(stop => stop());
}
async function restoreBrowserSession(user){
  const fields=['name','customTeamName','shieldUrl','shieldConfig','customShield','useCustomShield','avatarConfig','favoriteTeam','teamImage','team'];
  const values=await Promise.all(fields.map(field=>get(ref(db,`users/${user.uid}/${field}`)).then(snapshot=>snapshot.val()).catch(()=>null)));
  if(me||browserLoginChosen)return;
  const profile=Object.fromEntries(fields.map((field,index)=>[field,values[index]]));
  clearIdentityWait();
  connectionState='connecting';
  const club=typeof profile.team==='object'?profile.team:{},favorite=typeof profile.favoriteTeam==='object'?profile.favoriteTeam:{},crest=profile.shieldConfig||profile.customShield?.config;
  identify({uid:user.uid,name:profile.name||user.displayName||'Jogador',teamName:profile.customTeamName||'Time sem nome',shield:profile.useCustomShield?(crest?{config:crest,initials:profile.customTeamName||profile.name}:{url:typeof profile.customShield==='string'?profile.customShield:profile.shieldUrl||null}):{url:profile.shieldUrl||favorite.logo||club.image||club.logo||profile.teamImage||null}});
  subscribeRooms();
}
const gameUrl=location.href;
const penaltyMode = /\/shootout(?:\.html)?\/?$/.test(location.pathname);
const websitePenalty = penaltyMode && window.self === window.top;
const ticMode = /\/jogo-da-velha\/?$/.test(location.pathname);
const duelMode = penaltyMode || ticMode;
const gameMode = ticMode ? 'tic-tac-toe' : penaltyMode ? 'shootout' : 'football';
const gameName = ticMode ? 'Jogo da Velha' : penaltyMode ? 'Duelo de Pênaltis' : 'Partidas';
const matchesMode = room => (room?.mode || 'football') === gameMode;
if (duelMode) document.title = gameName + ' · ADMBall';

let tournaments = {}, tournamentView = null, stopTournaments = null;
let tournamentLoading = true, tournamentBusy = false, tournamentError = '';

function watchTournaments() {
  if (ticMode) return;
  stopTournaments?.();
  tournamentLoading = true;
  stopTournaments = onValue(ref(db, 'admball/tournaments'), snapshot => {
    tournaments = snapshot.val() || {};
    tournamentLoading = false;
    if (tournamentView && !roomId) renderTournament();
  }, () => {
    tournamentLoading = false;
    tournamentError = 'Não foi possível carregar os campeonatos.';
    if (tournamentView && !roomId) renderTournament();
  });
}

function navigateTournament(view) {
  tournamentView = view;
  tournamentError = '';
  render();
}

function renderTournament() {
  paintTournamentScreen(root, {
    tournaments, view: tournamentView, mode: gameMode, uid: me.uid,
    waiting: tournamentLoading, busy: tournamentBusy, error: tournamentError, esc, rooms,
    onNavigate: navigateTournament, onAction: tournamentAction, onRoom: openTournamentRoom,
  });
}

async function callTournament(action, fields) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sua sessão expirou. Entre novamente.');
  const response = await fetch('/api/admball-tournament', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...fields }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Não foi possível atualizar o campeonato.');
  return result;
}

async function tournamentAction(action, fields) {
  if (tournamentBusy) return;
  if (action === 'forfeit' && !confirm('Desistir deste confronto? O adversário será classificado.')) return;
  if (action === 'cancel' && !confirm('Cancelar o campeonato e encerrar as inscrições?')) return;
  tournamentBusy = true;
  tournamentError = '';
  renderTournament();
  try {
    const result = await callTournament(action, fields);
    if (action === 'create') tournamentView = result.id;
    if (action === 'cancel') tournamentView = 'list';
  } catch (error) {
    tournamentError = error.message;
  } finally {
    tournamentBusy = false;
    if (tournamentView && !roomId) renderTournament();
  }
}

function openTournamentRoom(id) {
  const room = rooms[id];
  if (roomId || !room || room.tournamentId !== tournamentView ||
      room.status === 'finished' || !room.players?.[me.uid]) return;
  roomId = id;
  selectedTeam = room.players[me.uid].team;
  enterRoom(id, room.hostUid === me.uid, true);
}

function render(){if(!me){root.innerHTML=`<header><div class="brand"><div class="mark">A</div><div><strong>ADMBall</strong><small>FUTEBOL ENTRE AMIGOS</small></div></div></header><section class="welcome"><div class="eyebrow">MINIJOGOS · BR-DEPRESSÃO</div><h1>Partiu pro jogo?</h1><p>Entre com a mesma conta do app para encontrar salas, jogar e acompanhar os resultados.</p></section><form class="login-card" id="browserLogin"><label>Email<input id="loginEmail" type="email" autocomplete="username" placeholder="voce@email.com" required></label><label>Senha<input id="loginPassword" type="password" autocomplete="current-password" placeholder="Sua senha" required></label><button class="primary" type="submit">Entrar e ver salas</button><div class="login-error" role="alert">${esc(root.dataset.error||'')}</div><small>Este acesso é para testar o ADMBall no navegador com sua conta do app.</small></form>`;document.querySelector('#browserLogin').onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('button');button.disabled=true;button.textContent='Entrando…';root.dataset.error='';try{const credential=await signInWithEmailAndPassword(auth,document.querySelector('#loginEmail').value.trim(),document.querySelector('#loginPassword').value);const fields=['name','customTeamName','shieldUrl','shieldConfig','useCustomShield'];const values=await Promise.all(fields.map(field=>get(ref(db,`users/${credential.user.uid}/${field}`)).then(s=>s.val()).catch(()=>null)));const p=Object.fromEntries(fields.map((field,i)=>[field,values[i]]));connectionState='connecting';identify({uid:credential.user.uid,name:p.name||credential.user.displayName||'Jogador',teamName:p.customTeamName||'Time sem nome',shield:p.useCustomShield&&p.shieldConfig?{config:p.shieldConfig}:{url:p.shieldUrl||p.favoriteTeam?.logo||null}});subscribeRooms()}catch(error){root.dataset.error=error.code==='auth/invalid-credential'?'Email ou senha incorretos.':error.code==='auth/too-many-requests'?'Muitas tentativas. Aguarde um pouco e tente novamente.':'Não foi possível entrar. Confira sua conexão e os dados.';render()}};return}
if (!duelMode && footballEntry === 'home' && connectionState === 'connecting') { renderFootballEntryLoading(); return; }
if (!duelMode && auth.currentUser?.uid === me.uid) void personalControls.load(me.uid);
if (tournamentView && !ticMode) { renderTournament(); return; }
if (!duelMode && footballEntry === 'solo-modes') {
  if (!root.querySelector('#soloModes')) renderSoloModes();
  return;
}
if (!duelMode && footballEntry === 'solo-season') {
  if (!root.querySelector('#soloSeason')) soloSeasonView.render();
  return;
}
if (!duelMode && footballEntry === 'solo') {
  if (!root.querySelector('#soloSetup')) renderSoloSetup();
  return;
}
if (!duelMode && footballEntry === 'ranking') {
  if (!root.querySelector('.admball-ranking')) mountRanking(root, {
    getToken: () => auth.currentUser.getIdToken(),
    escape: esc,
    identity: row => {
      const online = social?.onlinePlayers().find(player => player.uid === row.uid);
      return playerIdentityMarkup(online || row, 'room-player-art');
    },
    onBack: () => openFootballEntry('home', '#footballRanking'),
  });
  return;
}
if (!duelMode && footballEntry === 'rooms' && connectionState === 'ready') {
  renderFootballRoomFinder();
  return;
}
if (!duelMode && connectionState === 'ready' && footballEntry !== 'rooms') {
  renderFootballEntry();
  return;
}
root.innerHTML=`<header><div class="brand"><div class="mark">A</div><div><strong>ADMBall</strong><small>MINIJOGOS · BR-DEPRESSÃO</small></div></div><div class="profile">${shieldMarkup(me,'profile-crest')}<div><strong>${esc(me.name)}</strong><small>${esc(me.teamName)}</small></div></div></header><div class="browser-heading"><h1>${gameName}</h1><div class="toolbar"><div class="tabs"><button class="tab active" id="available">Salas ao vivo</button>${!websitePenalty ? '<button class="tab" id="history">Resultados</button>' : ''}${!ticMode && !websitePenalty ? '<button class="tab" id="championships">Campeonatos</button>' : ''}</div><button class="primary" id="create" ${connectionState==='ready'?'':'disabled'}>Criar sala</button></div></div>${connectionState==='error'?`<p class="login-error" role="alert">${esc(root.dataset.error)}</p><button class="secondary" id="useBrowserLogin">Entrar com email e senha</button>`:connectionState==='connecting'?'<p class="status">Conectando às salas…</p>':''}<div id="rooms"></div><nav id="roomPages" aria-label="Páginas de partidas" hidden></nav>`;
document.querySelector('#useBrowserLogin')?.addEventListener('click',()=>{browserLoginChosen=true;me=null;root.dataset.error='';render()});document.querySelector('#create').onclick=createDialog;
document.querySelector('#available').onclick=()=>selectRoomTab(false);
document.querySelector('#history')?.addEventListener('click', () => selectRoomTab(true));
document.querySelector('#championships')?.addEventListener('click', () => navigateTournament('list'));
if (!duelMode && connectionState === 'ready') {
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'secondary';
  back.textContent = 'Voltar ao início';
  back.onclick = () => openFootballEntry('home', '#footballOnline');
  root.querySelector('#available').before(back);
}
if (penaltyMode) {
  const avatarButton = document.createElement('button');
  avatarButton.className = 'secondary';
  avatarButton.type = 'button';
  avatarButton.textContent = 'Ver meu avatar 3D';
  avatarButton.disabled = connectionState !== 'ready';
  avatarButton.onclick = async () => {
    avatarButton.disabled = true;
    const uid = auth.currentUser?.uid;
    try {
      await showAvatarPreview(async () => {
        if (!uid) return null;
        return (await get(ref(db, `users/${uid}/avatarConfig`))).val();
      });
    } finally {
      avatarButton.disabled = false;
    }
  };
  document.querySelector('#create').before(avatarButton);
}
if (penaltyMode && !roomId) attachPenaltyChallenge(root, {
  ready: connectionState === 'ready', player: me, esc, shieldMarkup,
  getIdToken: () => auth.currentUser?.getIdToken(),
});
renderRoomPage();
}

let roomPage = 0;
let roomHistory = false;
let footballEntry = 'home';

function renderFootballEntryLoading() {
  if (root.querySelector('.entry-bootstrap-loading')) return;
  root.innerHTML = `<section class="entry-bootstrap-loading" role="status" aria-live="polite">
    <div class="entry-wordmark">ADM<span>Ball</span></div>
    <span class="bridge-spinner" aria-hidden="true"></span>
    <strong>Preparando o ADMBall</strong>
    <small>Carregando jogadores e partidas…</small>
  </section>`;
  const loading = root.querySelector('.entry-bootstrap-loading');
  setTimeout(() => {
    if (!loading.isConnected || connectionState !== 'connecting') return;
    authDiagnostic('entry_loading_timeout', { authenticated: auth.currentUser?.uid === me?.uid });
    loading.querySelector('.bridge-spinner').remove();
    loading.querySelector('strong').textContent = 'A conexão está demorando';
    loading.querySelector('small').textContent = 'Tente carregar o ADMBall novamente.';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'secondary';
    retry.textContent = 'Tentar novamente';
    retry.onclick = () => location.reload();
    loading.append(retry);
  }, 12000);
}

function openFootballEntry(view, focusSelector) {
  if (view === 'rooms') selectedFinderRoom = null;
  footballEntry = view;
  roomPage = 0;
  roomHistory = false;
  render();
  root.querySelector(focusSelector)?.focus();
}

function isPublicRoom(room) {
  return room.access !== 'private' && room.config?.access !== 'private';
}

const isPrivateRoomId = id => /^p_[a-f0-9]{32}$/.test(id || '');
const roomPathFor = id => `admball/${isPrivateRoomId(id) ? 'privateRooms' : 'rooms'}/${id}`;
const signalPathFor = id => `admball/${isPrivateRoomId(id) ? 'privateSignals' : 'signals'}/${id}`;

async function joinPrivateCode(code) {
  const token = await auth.currentUser.getIdToken();
  const response = await fetch('/api/admball-private-join', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Não foi possível abrir a sala.');
  enterRoom(result.id, result.host);
}

function openPrivateRoom() {
  const dialog = document.createElement('dialog');
  dialog.className = 'solo-field-dialog';
  dialog.innerHTML = `<form><h2>Entrar com código</h2>
    <label>Código do convite <input name="code" required maxlength="34" autocomplete="off" spellcheck="false"></label>
    <p role="status"></p><div><button type="button" class="secondary">Cancelar</button>
    <button type="submit" class="primary">Entrar</button></div></form>`;
  dialog.querySelector('[type=button]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.querySelector('form').onsubmit = async event => {
    event.preventDefault();
    if (joiningRoom || roomId || hostedRoom()) {
      dialog.querySelector('[role=status]').textContent = 'Encerre sua sala atual antes de entrar em outra.';
      return;
    }
    const form = event.currentTarget;
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    joiningRoom = true;
    try {
      await joinPrivateCode(form.elements.code.value);
      if (dialog.open) dialog.close();
    } catch (error) {
      dialog.querySelector('[role=status]').textContent = error.message;
    } finally {
      joiningRoom = false;
      submit.disabled = false;
    }
  };
  document.body.append(dialog);
  dialog.showModal();
}

let openInvitesFromPush = new URLSearchParams(location.search).has('invites');

function refreshSocialControls() {
  if (!social) return;
  const inbox = root.querySelector('#footballInvites');
  const count = social.receivedInvites().length;
  if (inbox) {
    const badge = inbox.querySelector('.entry-invite-count');
    badge.textContent = count;
    badge.hidden = !count;
    inbox.setAttribute('aria-label', count ? `Convites, ${count} pendentes` : 'Convites');
  }
  if (inbox && openInvitesFromPush && social.inboxReady) {
    openInvitesFromPush = false;
    openSocialDialog();
  }
  const target = root.querySelector('#footballPlayers');
  if (!target) return;
  const players = social.onlinePlayers();
  const visiblePlayers = players.slice(0, 5);
  const avatars = visiblePlayers.map(player => {
    const appearance = player.avatarSvg ? player : Object.values(rooms)
      .map(room => room.players?.[player.uid]).find(member => member?.avatarSvg || member?.shield) || player;
    return `<span class="entry-online-avatar" title="${esc(player.name)}">${playerIdentityMarkup(appearance, 'room-player-art')}</span>`;
  }).join('');
  const overflowCount = Math.max(0, players.length - visiblePlayers.length);
  target.innerHTML = social.ready
    ? `<span class="entry-online-label"><i aria-hidden="true"></i>Jogadores online <b>${players.length}</b></span>
      ${avatars ? `<div class="football-entry-avatars">${avatars}${overflowCount ? `<span class="entry-online-overflow" title="Mais ${overflowCount} jogadores online">+${overflowCount}</span>` : ''}</div>` : ''}`
    : '<span>Presença indisponível</span>';
}

function openSocialDialog(send = false) {
  if (!social || document.querySelector('#footballSocialDialog')) return;
  const opener = document.activeElement;
  const session = social;
  const id = roomId;
  const dialog = document.createElement('dialog');
  dialog.id = 'footballSocialDialog';
  dialog.className = 'solo-field-dialog football-room-dialog football-social-dialog';
  dialog.setAttribute('aria-labelledby', 'footballSocialTitle');
  dialog.innerHTML = `<form method="dialog"><header class="football-social-header">
      <span class="football-social-icon">${menuIcon('mail')}</span>
      <h2 id="footballSocialTitle">${send ? 'Convidar jogadores' : 'Convites'}</h2>
      <button class="secondary" value="close" aria-label="Fechar convites">×</button>
    </header>
    ${send ? '' : '<label class="football-social-availability"><input type="checkbox" id="invitesAvailable"> Disponível para receber convites</label>'}
    ${!send && isNativeWebView && me.pushSupported ? '<button type="button" class="secondary" id="enablePush">Ativar avisos no celular</button>' : ''}
    <section class="social-list" aria-label="${send ? 'Jogadores disponíveis' : 'Convites recebidos'}"></section>
    <p role="status"></p><div><button class="secondary">Fechar</button></div></form>`;
  const list = dialog.querySelector('.social-list');
  const status = dialog.querySelector('[role=status]');
  const showEmpty = () => {
    if (!list.children.length) list.innerHTML = `<p class="football-social-empty">${send ? 'Nenhum jogador disponível agora.' : 'Nenhum convite pendente.'}</p>`;
  };
  const availability = dialog.querySelector('#invitesAvailable');
  dialog.querySelector('#enablePush')?.addEventListener('click', () => {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ADMBALL_ENABLE_PUSH' }));
  });
  if (availability) {
    availability.checked = session.available;
    availability.onchange = async () => {
      availability.disabled = true;
      try { await session.setAvailable(availability.checked); }
      catch { status.textContent = 'Não foi possível atualizar sua disponibilidade.'; }
      finally { availability.disabled = false; availability.checked = session.available; }
    };
  }
  if (send) {
    const players = session.inviteTargets().filter(player =>
      player.uid !== me.uid && !roomData?.players?.[player.uid]);
    for (const player of players) {
      const row = document.createElement('article');
      row.innerHTML = `${playerIdentityMarkup(player, 'room-player-art')}<span>${esc(player.name)}
        <small> · ${player.online ? 'Online' : 'Aviso no celular'}</small></span>
        <button type="button" class="secondary">Convidar</button>`;
      const button = row.querySelector('button');
      button.onclick = async () => {
        button.disabled = true;
        try {
          if (roomId !== id || roomData?.status !== 'waiting') throw new Error('A sala não está mais aguardando.');
          await session.invite(player.uid, id);
          button.textContent = 'Enviado';
          void auth.currentUser.getIdToken().then(token => fetch('/api/admball-push', {
            method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'send-invite', to: player.uid }),
          })).then(async response => {
            const result = await response.json();
            if (!response.ok) throw new Error('Falha no envio');
            if (result.reason === 'no_device') status.textContent = 'Convite no jogo enviado. A pessoa ainda não tem um celular registrado para avisos.';
            else if (result.reason === 'provider_rejected') status.textContent = 'Convite no jogo enviado. O serviço de notificações recusou o aviso no celular.';
            else if (result.sent > 0) status.textContent = 'Convite no jogo enviado. O aviso foi encaminhado ao serviço de notificações.';
            else status.textContent = 'Convite no jogo enviado. O aviso no celular não foi encaminhado.';
          }).catch(() => {
            status.textContent = 'Convite no jogo enviado. Não foi possível enviar o aviso no celular.';
          });
        } catch {
          status.textContent = 'Convite indisponível. A pessoa pode ter saído ou já ter um convite seu.';
          button.disabled = false;
        }
      };
      list.append(row);
    }
  } else {
    for (const invite of session.receivedInvites()) {
      const row = document.createElement('article');
      row.innerHTML = `<span class="football-social-icon">${menuIcon('mail')}</span><span><strong>${esc(invite.senderName)}</strong><small>Convidou você para jogar</small></span>
        <button type="button" class="primary">Aceitar</button><button type="button" class="secondary">Recusar</button>`;
      const [accept, decline] = row.querySelectorAll('button');
      decline.onclick = async () => {
        try { await session.dismiss(invite.sender); row.remove(); showEmpty(); }
        catch { status.textContent = 'Não foi possível recusar o convite.'; }
      };
      accept.onclick = async () => {
        if (joiningRoom || roomId || hostedRoom()) { status.textContent = 'Saia da sua sala atual antes de aceitar.'; return; }
        accept.disabled = true;
        try {
          if (!session.receivedInvites().some(item => item.sender === invite.sender && item.roomId === invite.roomId)) {
            throw new Error('O convite expirou.');
          }
          if (isPrivateRoomId(invite.roomId)) {
            joiningRoom = true;
            try { await joinPrivateCode(invite.roomId); } finally { joiningRoom = false; }
          } else {
            const room = (await get(ref(db, roomPathFor(invite.roomId)))).val();
            const players = Object.values(room?.players || {});
            const team = room?.status === 'waiting' && !room.seriesResults?.length && ['blue', 'red'].find(side =>
              players.filter(player => !player.spectator && player.team === side).length < room.teamSize);
            if (!await join(invite.roomId, team || null, !team, { quiet: true })) throw new Error('A sala não está mais disponível.');
          }
          void session.dismiss(invite.sender).catch(() => {});
          dialog.close();
        } catch (error) {
          status.textContent = error.message;
          accept.disabled = false;
        }
      };
      list.append(row);
    }
  }
  showEmpty();
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (opener?.isConnected) opener.focus();
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

onAuthStateChanged(auth, user => {
  if (!social || user?.uid === social.uid) return;
  social.stop();
  social = null;
  stopRooms?.();
  stopRooms = null;
});

function renderFootballEntry() {
  const current = root.querySelector('[data-football-entry]');
  if (current?.dataset.footballEntry !== footballEntry) {
    const home = footballEntry === 'home';
    const action = (id, icon, title, description, variant) => `<button type="button" class="entry-play entry-play-${variant}" id="${id}">
      <span class="entry-play-icon">${menuIcon(icon)}</span><span class="entry-play-copy"><strong>${title}</strong>
      <small>${description}</small></span><span class="entry-play-arrow">${menuIcon('arrow')}</span></button>`;
    root.innerHTML = `<section class="football-entry" data-football-entry="${footballEntry}">
      <div class="football-entry-info">
        <div class="entry-wordmark">ADM<span>Ball</span></div>
        ${home ? '' : '<button class="secondary" id="footballBack">Voltar</button>'}
        <div class="entry-intro"><h1>${home ? 'Bora jogar?' : 'Jogar online'}</h1>
        <p>${home ? 'Escolha como vai ser a partida.' : 'Procure uma partida ou entre numa sala.'}</p></div>
        <div id="footballPlayers"></div>
        <nav class="entry-shortcuts" aria-label="Atalhos">
          <button type="button" class="entry-shortcut" id="footballInvites">${menuIcon('mail')}<span>Convites</span><b class="entry-invite-count" hidden></b></button>
          <button type="button" class="entry-shortcut" id="footballRanking">${menuIcon('trophy')}<span>Ranking</span></button>
        </nav>
      </div>
      <div class="football-entry-field" aria-hidden="true"></div>
      <nav class="football-entry-actions" aria-label="Opções de jogo">
        ${home ? `
          ${action('footballSolo', 'player', 'Jogar sozinho', 'Escolha as regras', 'lime')}
          ${action('footballOnline', 'players', 'Jogar online', 'Encontre jogadores', 'cyan')}
          ${action('footballCreate', 'plus', 'Criar sala', 'Jogue com seu grupo', 'blue')}
        ` : `
          ${action('footballQuick', 'players', 'Partida rápida', 'Duelo 1 × 1', 'lime')}
          ${action('footballRooms', 'player', 'Encontrar sala', 'Entre ou assista', 'cyan')}
          ${action('footballPrivate', 'key', 'Entrar com código', 'Acesse uma sala privada', 'blue')}
          <p id="footballQuickStatus" role="status"></p>
        `}
      </nav>
    </section>`;
    root.querySelector('#footballOnline')?.addEventListener('click', () => openFootballEntry('online', '#footballQuick'));
    root.querySelector('#footballSolo')?.addEventListener('click', () => openFootballEntry('solo-modes', '#soloNormal'));
    root.querySelector('#footballBack')?.addEventListener('click', () => openFootballEntry('home', '#footballOnline'));
    root.querySelector('#footballRooms')?.addEventListener('click', () => openFootballEntry('rooms', '#finderBack'));
    root.querySelector('#footballPrivate')?.addEventListener('click', openPrivateRoom);
    root.querySelector('#footballInvites').onclick = () => openSocialDialog();
    root.querySelector('#footballRanking').onclick = () => openFootballEntry('ranking', '[data-back]');
    root.querySelector('#footballCreate')?.addEventListener('click', () => {
      if (!resumeHostedFootballRoom()) createDialog();
    });
    root.querySelector('#footballQuick')?.addEventListener('click', event => void startQuickFootball(event.currentTarget));
  }

  refreshSocialControls();
}

const soloFormats = {
  classic: 'Normal', goldenGoal: 'Gol de ouro', firstToThree: 'Até 3 gols', goalRush: 'Chuva de gols',
};
const soloTurfs = { classic: 'Listras largas', fine: 'Listras finas', plain: 'Gramado uniforme', checker: 'Xadrez', diagonal: 'Diagonal' };
let soloOptions = { teamSize: 1, difficulty: 'medium', format: 'classic', ballModel: 'classic' };
const soloLeagues = { 'bra.1': 'A', 'bra.2': 'B', 'bra.3': 'C', 'bra.4': 'D' };
const soloCatalog = new Map();
let brazilCatalogRequest;

function loadBrazilCatalog() {
  brazilCatalogRequest ??= fetch('/admball/brazil-clubs-2026.json').then(response => {
    if (!response.ok) throw new Error('Catálogo indisponível');
    return response.json();
  }).catch(error => {
    brazilCatalogRequest = null;
    throw error;
  });
  return brazilCatalogRequest;
}

const soloSeasonView = createSoloSeasonView({
  root, escape: esc, shieldMarkup, loadCatalog: loadBrazilCatalog,
  getUser: () => me.uid,
  back: () => openFootballEntry('solo-modes', '#soloChampionship'),
  play: (home, away, game, clubId, difficulty, durationSeconds) => {
    const playerHome = home.id === clubId;
    const clubs = playerHome ? { blue: home, red: away } : { blue: away, red: home };
    startSoloMatch(createMatchConfig({ kind: 'solo', difficulty, durationSeconds, teamSize: 1 }), randomKickoff(), clubs, { ...game, playerHome });
  },
});

function randomKickoff() {
  return crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? 'blue' : 'red';
}

function renderSoloModes() {
  root.innerHTML = `<section class="football-entry" id="soloModes">
    <div class="football-entry-info"><button class="secondary" id="soloModesBack">Voltar</button><h1>Jogar sozinho</h1></div>
    <div class="football-entry-field" aria-hidden="true"></div>
    <div class="football-entry-actions">
      <button class="primary" id="soloNormal">Jogo normal</button>
      <button class="secondary" id="soloQuick">Jogo avulso com times aleatórios</button>
      <button class="secondary" id="soloChampionship">Campeonato brasileiro</button>
      <p id="soloModeStatus" role="status"></p>
    </div>
  </section>`;
  root.querySelector('#soloModesBack').onclick = () => openFootballEntry('home', '#footballSolo');
  root.querySelector('#soloNormal').onclick = () => openFootballEntry('solo', '#soloBack');
  root.querySelector('#soloChampionship').onclick = () => openFootballEntry('solo-season', '#soloSeasonBack');
  root.querySelector('#soloQuick').onclick = async event => {
    const button = event.currentTarget;
    const status = root.querySelector('#soloModeStatus');
    button.disabled = true;
    status.textContent = 'Sorteando os clubes…';
    try {
      const catalog = await loadBrazilCatalog();
      if (!button.isConnected || roomId) return;
      const [blue, red] = shuffled(DIVISIONS.flatMap(tier => catalog[tier]));
      startSoloMatch(createMatchConfig({ kind: 'solo' }), randomKickoff(), { blue, red });
    } catch {
      status.textContent = 'Não foi possível carregar os clubes. Tente novamente.';
    } finally {
      button.disabled = false;
    }
  };
}

async function loadSoloLeague(league) {
  if (soloCatalog.has(league)) return soloCatalog.get(league);
  const division = soloLeagues[league];
  const backup = (await loadBrazilCatalog())[division];
  soloCatalog.set(league, [...backup].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
}

function soloClub(key) {
  const [league, id] = key?.split(':') || [];
  return soloCatalog.get(league)?.find(club => club.id === id);
}

function configureSoloClubs(form) {
  const blue = form.elements.blueClub;
  const red = form.elements.redClub;
  const status = form.querySelector('#soloClubStatus');
  const retry = form.querySelector('#soloClubRetry');
  const updateCrests = () => {
    for (const select of [blue, red]) {
      const crest = form.querySelector(`[data-club-crest="${select.name}"]`);
      const club = soloClub(select.value);
      crest.hidden = !club;
      if (club) crest.src = club.shield.url;
      else crest.removeAttribute('src');
      const button = form.querySelector(`[data-random-club="${select.name}"]`);
      button.innerHTML = club ? `<img src="${esc(club.shield.url)}" alt=""> Sortear outro` : 'Sortear time';
    }
  };
  const load = async () => {
    retry.hidden = true;
    status.textContent = 'Carregando clubes…';
    const results = await Promise.allSettled(Object.keys(soloLeagues).map(loadSoloLeague));
    if (!form.isConnected) return;
    const groups = Object.entries(soloLeagues).map(([league, label]) => {
      const clubs = soloCatalog.get(league);
      return clubs ? `<optgroup label="Série ${label}">${clubs.map(club =>
        `<option value="${league}:${esc(club.id)}">${esc(club.name)}</option>`).join('')}</optgroup>` : '';
    }).join('');
    for (const select of [blue, red]) {
      const selected = select.value || soloOptions[select.name];
      select.innerHTML = `<option value="">${select === blue ? 'Meu time do ADMBall' : 'Vermelho'}</option>${groups}`;
      if (soloClub(selected)) select.value = selected;
      form.querySelector(`[data-random-club="${select.name}"]`).disabled = !groups;
    }
    updateCrests();
    retry.hidden = results.every(result => result.status === 'fulfilled');
    status.textContent = retry.hidden ? '' : 'Não foi possível carregar todos os clubes.';
  };
  for (const select of [blue, red]) {
    select.addEventListener('change', updateCrests);
    form.querySelector(`[data-random-club="${select.name}"]`).onclick = () => {
      const other = select === blue ? red : blue;
      const choices = [...select.querySelectorAll('optgroup option')].filter(option => option.value !== other.value && option.value !== select.value);
      if (!choices.length) return;
      select.value = choices[Math.floor(Math.random() * choices.length)].value;
      updateCrests();
    };
  }
  retry.onclick = load;
  void load();
}

function soloSideName(match, side) {
  return match?.soloClubs?.[side]?.name
    || (match?.localSolo && side === 'blue' ? match.players?.[match.hostUid]?.teamName : '')
    || teamLabel(side);
}

function renderSoloSetup() {
  const options = (choices, selected) => Object.entries(choices).map(([value, label]) =>
    `<option value="${value}" ${String(selected) === value ? 'selected' : ''}>${label}</option>`).join('');
  root.innerHTML = `<section class="football-entry solo-entry">
    <div class="football-entry-info"><button class="secondary" id="soloBack">Voltar</button><h1>Jogar sozinho</h1>
      <p id="soloFormatSummary"></p></div>
    <div class="solo-preview">
      <div class="solo-pitch" aria-hidden="true">
        <div class="solo-pitch-lines"><i></i><i></i></div>
        <div class="solo-formation solo-formation-blue"></div>
        <div class="solo-formation solo-formation-red"></div>
        <span class="ball-preview solo-pitch-ball"></span>
      </div>
      <small id="soloPreviewCount" aria-live="polite"></small>
    </div>
    <form id="soloSetup">
      <div class="solo-settings">
        <label>Jogadores por time<select name="teamSize">${options(Object.fromEntries(TEAM_SIZES.map(size => [size, `${size} × ${size}`])), soloOptions.teamSize)}</select></label>
        <label>Dificuldade<select name="difficulty">${options({ easy: 'Fácil', medium: 'Médio', hard: 'Difícil' }, soloOptions.difficulty)}</select></label>
      </div>
      <fieldset><legend>Clubes</legend>
        <div class="solo-settings solo-club-settings">
          <div><label>Seu time<span><img data-club-crest="blueClub" alt="" hidden><select name="blueClub"><option value="">Meu time do ADMBall</option></select></span></label>
          <button type="button" class="secondary solo-draw" data-random-club="blueClub" disabled>Sortear time</button></div>
          <div><label>Adversário<span><img data-club-crest="redClub" alt="" hidden><select name="redClub"><option value="">Vermelho</option></select></span></label>
          <button type="button" class="secondary solo-draw" data-random-club="redClub" disabled>Sortear time</button></div>
        </div>
        <div class="solo-club-status"><span id="soloClubStatus" role="status"></span><button type="button" class="secondary" id="soloClubRetry" hidden>Tentar novamente</button></div>
      </fieldset>
      <fieldset><legend>Formato</legend><div class="solo-formats">${Object.entries(soloFormats).map(([format, label], index) =>
        `<label><input type="radio" name="format" value="${format}" ${format === soloOptions.format ? 'checked' : ''}><span aria-hidden="true">${['◷', '★', '◎', 'ϟ'][index]}</span>${label}</label>`).join('')}</div></fieldset>
      <div class="solo-settings"><label id="soloTime"><span></span><select name="durationSeconds">${options(Object.fromEntries(SOLO_MATCH_TIMES.map(time => [time, `${time / 60} min`])), soloOptions.durationSeconds ?? 120)}</select></label></div>
      <fieldset><legend>Bola</legend><div class="solo-balls">${Object.entries(ballModels).map(([model, label]) =>
        `<label><input type="radio" name="ballModel" value="${model}" ${model === soloOptions.ballModel ? 'checked' : ''}><span class="ball-preview" data-ball-model="${model}" aria-hidden="true"></span>${label}</label>`).join('')}</div></fieldset>
      <button class="primary" type="submit">Começar partida</button>
    </form>
  </section>`;
  const form = root.querySelector('#soloSetup');
  configureSoloClubs(form);
  const updateFormat = () => {
    const format = form.elements.format.value;
    const time = root.querySelector('#soloTime');
    time.hidden = !MATCH_FORMATS[format].configurableTime;
    form.elements.durationSeconds.disabled = time.hidden;
    time.querySelector('span').textContent = format === 'goldenGoal' ? 'Tempo máximo' : 'Duração';
    root.querySelector('#soloFormatSummary').textContent = {
      classic: 'Empate no tempo normal? Mais um minuto de gol de ouro.',
      goldenGoal: 'O primeiro gol vence.',
      firstToThree: 'Quem marcar três gols primeiro vence.',
      goalRush: '90 segundos em campo curto.',
    }[format];
  };
  const updatePreview = () => {
    const size = Number(form.elements.teamSize.value);
    const markers = Array.from({ length: size }, () => '<i></i>').join('');
    form.parentElement.querySelectorAll('.solo-formation').forEach(team => {
      team.innerHTML = markers;
    });
    root.querySelector('.solo-pitch-ball').dataset.ballModel = form.elements.ballModel.value;
    root.querySelector('#soloPreviewCount').textContent = `${size} × ${size}`;
  };
  form.addEventListener('change', event => {
    if (event.target.name === 'format') updateFormat();
    if (['teamSize', 'ballModel'].includes(event.target.name)) updatePreview();
  });
  updateFormat();
  updatePreview();
  root.querySelector('#soloBack').onclick = () => openFootballEntry('solo-modes', '#soloNormal');
  form.onsubmit = event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    soloOptions = { ...values, teamSize: Number(values.teamSize) };
    if (values.durationSeconds) soloOptions.durationSeconds = Number(values.durationSeconds);
    pickSoloField();
  };
}

function pickSoloField() {
  const soloClubs = { blue: soloClub(soloOptions.blueClub), red: soloClub(soloOptions.redClub) };
  const coinFace = crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? 'Cara' : 'Coroa';
  const winner = coinFace === 'Cara' ? 'blue' : 'red';
  const kickoffTeam = otherTeam(winner);
  const humanChooses = winner === 'blue';
  const choose = choices => choices[crypto.getRandomValues(new Uint8Array(1))[0] % choices.length];
  const field = humanChooses ? { turf: 'classic', lighting: 'day' }
    : { turf: choose(Object.keys(soloTurfs)), lighting: choose(['day', 'night']) };
  const dialog = document.createElement('dialog');
  dialog.className = 'solo-field-dialog';
  dialog.innerHTML = `<form>
    <h2>Cara ou coroa</h2>
    <p>${coinFace} · ${esc(soloSideName({ soloClubs }, winner))} escolhe o campo.</p>
    <p>Saída: ${esc(soloSideName({ soloClubs }, kickoffTeam))}.</p>
    ${humanChooses ? `<label>Gramado <select name="turf">${Object.entries(soloTurfs).map(([id, label]) =>
      `<option value="${id}">${label}</option>`).join('')}</select></label>
    <label>Iluminação <select name="lighting"><option value="day">Dia</option><option value="night">Noite</option></select></label>`
    : `<p>${soloTurfs[field.turf]} · ${field.lighting === 'day' ? 'Dia' : 'Noite'}</p>`}
    <div><button type="button" class="secondary">Voltar</button><button class="primary">Entrar em campo</button></div>
  </form>`;
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.querySelector('[type=button]').onclick = () => dialog.close();
  dialog.querySelector('form').onsubmit = event => {
    event.preventDefault();
    const selected = humanChooses ? Object.fromEntries(new FormData(event.currentTarget)) : field;
    dialog.close();
    startSoloMatch(createMatchConfig({ ...soloOptions, kind: 'solo', field: selected }), kickoffTeam, soloClubs);
  };
  dialog.showModal();
}

function startSoloMatch(config, kickoffTeam, soloClubs, seasonGame) {
  const players = soloRoster(me, config);
  for (const player of Object.values(players)) {
    const club = soloClubs?.[player.team];
    if (club) Object.assign(player, { shield: club.shield, teamName: club.name, avatarSvg: null });
  }
  roomId = 'local-solo';
  roomData = {
    localSolo: true, config, players, soloClubs, seasonGame, hostUid: me.uid, status: 'playing',
    teamSize: config.teamSize, duration: config.durationSeconds, ballModel: config.ballModel,
    startedAt: Date.now(),
    state: {
      positions: kickoff(players, fieldMode(config.field.size), kickoffTeam), ball: { x: 0, y: 0, vx: 0, vy: 0 },
      score: [0, 0], goals: [], countdown: 3, kickoffTeam, kickoffTime: 7, clock: config.durationSeconds,
    },
  };
  liveActions.clear();
  matchInputs.clear();
  actionTimes.clear();
  gameSurface.classList.add('local-solo');
  showGame();
}

function finishSoloMatch() {
  roomData.status = 'finished';
  if (roomData.seasonGame) soloSeasonView.record(roomData.seasonGame, finalScore(roomData));
  void showEndSequence(roomData, exitSoloMatch);
}

function exitSoloMatch() {
  if (soloPauseDialog.open) soloPauseDialog.close();
  setMatchAudio(false);
  gameSurface.classList.remove('local-solo');
  root.replaceChildren();
  returnToRoomList();
  root.querySelector('#soloBack, #soloSeasonBack, #soloQuick')?.focus();
}

function resumeHostedFootballRoom() {
  const own = hostedRoom();
  if (!own) return false;
  enterRoom(own[0], true);
  return true;
}

async function startQuickFootball(button) {
  if (joiningRoom || roomId || connectionState !== 'ready') return;
  if (resumeHostedFootballRoom()) return;
  button.disabled = true;
  const navigation = [root.querySelector('#footballBack'), root.querySelector('#footballRooms')];
  for (const action of navigation) action.disabled = true;
  const status = root.querySelector('#footballQuickStatus');
  status.textContent = 'Procurando uma vaga…';
  try {
    const candidates = Object.entries(rooms).filter(([, room]) =>
      room && isPublicRoom(room) && !room.tournamentId && matchesMode(room) &&
      room.transport === 'webrtc' && room.status === 'waiting' && room.teamSize === 1 && !room.seriesResults?.length &&
      (!room.config || (room.config.format === 'classic' && room.config.series === 'single' && !room.config.fillWithBots && !room.config.kingCourt)));
    candidates.sort(([, a], [, b]) => (a.createdAt || 0) - (b.createdAt || 0));
    for (const [id, room] of candidates) {
      const occupied = Object.values(room.players || {}).filter(player => !player.spectator);
      const team = ['blue', 'red'].find(side => !occupied.some(player => player.team === side));
      if (team && await join(id, team, false, { quiet: true })) return;
    }
    if (!button.isConnected || roomId) return;
    status.textContent = 'Abrindo uma sala para aguardar outro jogador…';
    await makeRoom(1, button, status);
  } finally {
    button.disabled = false;
    for (const action of navigation) action.disabled = false;
  }
}

function selectRoomTab(history) {
  roomHistory = history;
  roomPage = 0;
  renderRoomPage();
}

function showAvailable() {
  selectRoomTab(false);
}

let selectedFinderRoom = null;

function renderFootballRoomFinder() {
  if (!root.querySelector('.room-finder')) {
    root.innerHTML = `<section class="room-finder">
      <div class="room-finder-header">
        <button class="secondary" id="finderBack">← Voltar</button>
        <h1>Encontrar sala</h1>
        <button class="secondary" id="finderCode">Entrar com código</button>
      </div>
      <div class="room-finder-grid">
        <div class="room-finder-directory"><div id="finderList"></div>
          <button class="secondary" id="finderCreate">＋ Criar sala</button></div>
        <section id="finderDetails" aria-label="Prévia da sala"></section>
      </div>
    </section>`;
    root.querySelector('#finderBack').onclick = () => openFootballEntry('online', '#footballRooms');
    root.querySelector('#finderCode').onclick = openPrivateRoom;
    root.querySelector('#finderCreate').onclick = createDialog;
  }
  const entries = Object.entries(rooms)
    .filter(([, room]) => room && isPublicRoom(room) && !room.tournamentId && matchesMode(room) &&
      room.transport === 'webrtc' && ['waiting', 'playing'].includes(room.status))
    .sort(([, a], [, b]) => Number(a.status === 'playing') - Number(b.status === 'playing') ||
      (b.createdAt || 0) - (a.createdAt || 0))
    .map(([id, room]) => {
      const size = TEAM_SIZES.includes(Number(room.teamSize)) ? Number(room.teamSize) : 1;
      const players = Object.values(room.players || {}).filter(player => !player.spectator);
      const counts = ['blue', 'red'].map(team => players.filter(player => player.team === team).length);
      return { id, room, size, counts, name: room.players?.[room.hostUid]?.name || room.hostName || 'Jogador' };
    });
  const selected = entries.find(entry => entry.id === selectedFinderRoom) || entries[0];
  selectedFinderRoom = selected?.id ?? null;
  const list = root.querySelector('#finderList');
  const details = root.querySelector('#finderDetails');
  const focusedRoom = list.contains(document.activeElement) ? document.activeElement.dataset.finderRoom : null;
  const scrollTop = list.scrollTop;
  list.innerHTML = entries.length ? entries.map(({ id, room, size, counts, name }) => {
    const full = counts.every(count => count >= size);
    const status = room.status === 'playing' ? 'Em jogo' : full ? 'Lotada' : 'Com vagas';
    return `<button type="button" class="finder-room" data-finder-room="${esc(id)}" aria-pressed="${id === selectedFinderRoom}">
      <strong>Sala de ${esc(name)}</strong><span>${size} × ${size} · ${counts[0] + counts[1]}/${size * 2}</span>
      <small data-status="${status}">${status}</small></button>`;
  }).join('') : '<div class="empty"><strong>Nenhuma sala aberta agora</strong>Crie uma sala ou entre com um código de convite.</div>';
  list.scrollTop = scrollTop;
  for (const button of list.querySelectorAll('[data-finder-room]')) {
    if (button.dataset.finderRoom === focusedRoom) button.focus({ preventScroll: true });
    button.onclick = () => { selectedFinderRoom = button.dataset.finderRoom; renderFootballRoomFinder(); };
  }
  if (!selected) {
    details.hidden = true;
    details.innerHTML = '';
    return;
  }
  details.hidden = false;
  const { id, room, size, counts } = selected;
  const markers = count => Array.from({ length: size }, (_, index) =>
    `<i${index >= count ? ' class="finder-vacancy"' : ''}></i>`).join('');
  const format = room.config?.format || 'classic';
  const duration = MATCH_FORMATS[format]?.limitSeconds ?? room.config?.durationSeconds ?? room.duration ?? 120;
  const watching = room.status === 'playing' || Boolean(room.players?.[me.uid]) || room.config?.kingCourt;
  const canJoin = room.status === 'waiting' && !room.players?.[me.uid] && !room.seriesResults?.length;
  details.innerHTML = `<div class="solo-pitch finder-pitch" role="img" aria-label="Azul: ${counts[0]} de ${size}. Vermelho: ${counts[1]} de ${size}.">
    <div class="solo-pitch-lines"><i></i><i></i></div>
    <div class="solo-formation solo-formation-blue">${markers(counts[0])}</div>
    <div class="solo-formation solo-formation-red">${markers(counts[1])}</div>
    <span class="ball-preview solo-pitch-ball" data-ball-model="${esc(room.config?.ballModel || room.ballModel || 'classic')}"></span>
  </div>
  <h2>Sala de ${esc(selected.name)}</h2>
  <p>${esc(soloFormats[format] || 'Normal')}${format === 'firstToThree' ? '' : ` · ${Math.round(duration / 6) / 10} min`}</p>
  <div class="finder-actions">
    ${watching ? `<button class="primary" id="finderWatch">${room.players?.[me.uid] ? 'Voltar à sala' : room.status === 'playing' ? 'Assistir partida' : 'Ver fila da quadra'}</button>` : ''}
    ${canJoin ? ['blue', 'red'].map((team, index) => `<button class="primary" data-finder-team="${team}" ${counts[index] >= size ? 'disabled' : ''}>${counts[index] >= size ? (index ? 'Vermelho cheio' : 'Azul cheio') : (index ? 'Entrar no vermelho' : 'Entrar no azul')}</button>`).join('') : ''}
    ${room.hostUid === me.uid || me.isAdmin ? '<button class="secondary" id="finderDelete">Apagar sala</button>' : ''}
  </div>`;
  details.querySelector('#finderDelete')?.addEventListener('click', () => deleteHostedRoom(id));
  details.querySelector('#finderWatch')?.addEventListener('click', () => join(id, null, true));
  for (const button of details.querySelectorAll('[data-finder-team]')) {
    button.onclick = () => join(id, button.dataset.finderTeam, false);
  }
}

function renderRoomPage() {
  const container = root.querySelector('#rooms');
  const pager = root.querySelector('#roomPages');
  if (!container || !pager) return;
  for (const [id, selected] of [['available', !roomHistory], ['history', roomHistory]]) {
    const button = root.querySelector('#' + id);
    if (!button) continue;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', selected);
  }
  if (connectionState !== 'ready') return;

  const entries = Object.entries(rooms)
    .filter(([, room]) => room && isPublicRoom(room) && !room.tournamentId && matchesMode(room) && (roomHistory ? room.status === 'finished' && !room.temporaryResult : ['waiting', 'playing'].includes(room.status) && (room.transport === 'webrtc' || room.hostUid === me.uid || me.isAdmin)))
    .sort(([, a], [, b]) => (b.finishedAt || b.createdAt || 0) - (a.finishedAt || a.createdAt || 0));
  const perPage = innerHeight < 560 || innerWidth < 620 ? 1 : innerHeight < 900 ? 2 : 3;
  const pageCount = Math.max(1, Math.ceil(entries.length / perPage));
  roomPage = Math.min(roomPage, pageCount - 1);
  const page = entries.slice(roomPage * perPage, (roomPage + 1) * perPage);
  container.innerHTML = page.length ? page.map(([id, room]) => roomHistory
    ? `<article class="room result-card"><div><span class="badge">FINALIZADA</span><h2>${esc(room.teamSize)} × ${esc(room.teamSize)}</h2><p>Azul ${finalScore(room)[0]} — ${finalScore(room)[1]} Vermelho</p></div><button class="secondary" data-result="${esc(id)}">Ver resultado</button></article>`
    : roomMarkup(id, room)).join('')
    : roomHistory
      ? '<div class="empty"><strong>Sem resultados ainda</strong>As partidas finalizadas aparecem aqui.</div>'
      : '<div class="empty"><strong>Nenhuma sala aberta</strong>Crie uma sala para chamar a turma.</div>';
  pager.hidden = pageCount === 1;
  if (!pager.firstChild) pager.innerHTML = '<button type="button" data-step="-1">Anterior</button><span aria-live="polite"></span><button type="button" data-step="1">Próxima</button>';
  pager.querySelector('span').textContent = `${roomPage + 1} de ${pageCount}`;
  for (const button of pager.querySelectorAll('button')) {
    const next = roomPage + Number(button.dataset.step);
    button.disabled = next < 0 || next >= pageCount;
    button.onclick = () => { roomPage = next; renderRoomPage(); };
  }
  for (const button of container.querySelectorAll('[data-join]')) button.onclick = () => join(button.dataset.join, button.dataset.team, false);
  for (const button of container.querySelectorAll('[data-watch]')) button.onclick = () => join(button.dataset.watch, null, true);
  for (const button of container.querySelectorAll('[data-delete]')) button.onclick = () => deleteHostedRoom(button.dataset.delete);
  for (const button of container.querySelectorAll('[data-result]')) {
    button.onclick = () => {
      const match = rooms[button.dataset.result];
      if (match?.status === 'finished') {
        void recordHumanResult(button.dataset.result, match);
        showMatchResult(match);
      }
    };
  }
}
window.addEventListener('resize', renderRoomPage);

function hostedRoom(){return Object.entries(rooms).find(([,r])=>!r.tournamentId&&matchesMode(r)&&r.hostUid===me?.uid&&r.status!=='finished')}
function roomMarkup(id,r){
  const players=Object.values(r.players||{}).filter(p=>!p.spectator),blue=players.filter(p=>p.team==='blue'),red=players.filter(p=>p.team==='red'),cap=r.teamSize||1,live=r.status==='playing',spectators=Object.values(r.players||{}).filter(p=>p.spectator).length,hostPlayer=r.players?.[r.hostUid]||{name:r.hostName||'Jogador'},canDelete=r.hostUid===me.uid||me.isAdmin,membership=r.players?.[me.uid],hasActions=live||canDelete||Boolean(membership)||r.config?.kingCourt;
  const side=(team,members)=>{
    const label=team==='blue'?'Azul':'Vermelho',shown=members.slice(0,cap).map(p=>`<span class="room-member" title="${esc(p.name||'Jogador')}">${playerIdentityMarkup(p,'room-player-art')}<b>${esc(p.name||'Jogador')}</b>${p.uid===r.hostUid?'<i>HOST</i>':''}</span>`);
    for(let i=members.length;i<cap;i++)shown.push('<span class="room-member room-member-open"><span class="room-open-seat">＋</span><b>Vaga aberta</b></span>');
    const joinButton=live||membership||r.seriesResults?.length||r.transport!=='webrtc'?'':`<button class="room-team-join room-join-${team}" data-join="${id}" data-team="${team}" ${members.length>=cap?'disabled':''}>${members.length>=cap?`${label} cheio`:`Entrar no ${label.toLowerCase()}`}</button>`;
    return `<div class="room-side room-side-${team}"><div class="room-side-label">${team==='blue'?'AZUL':'VERMELHO'} <small>${members.length}/${cap}</small></div><div class="room-roster">${shown.join('')}</div>${joinButton}</div>`;
  };
  const enter = r.transport === 'webrtc' && (live || membership || r.config?.kingCourt)
    ? `<button class="secondary" data-watch="${id}">${membership ? (live ? 'Voltar à partida' : 'Voltar à sala') : live ? 'Assistir partida' : 'Ver fila da quadra'}</button>` : '';
  const actions=hasActions?`<div class="open-match-actions">${enter}${canDelete?`<button class="secondary room-delete" data-delete="${id}">${me.isAdmin&&r.hostUid!==me.uid?'Apagar sala':'Apagar minha sala'}</button>`:''}</div>`:'';
  return `<article class="room open-match ${live?'room-in-play':''} ${hasActions?'has-room-actions':'room-no-actions'}"><div class="room-match-heading"><span class="match-state ${live?'is-live':''}"><i></i>${live?'EM ANDAMENTO':'SALA ABERTA'}</span><span class="room-format">${cap} × ${cap}<i>·</i>${ticMode?'JOGO DA VELHA':penaltyMode?'PÊNALTIS':Math.ceil((r.duration||120)/60)+' MIN'}</span><span class="room-spectators">${spectators} ${spectators===1?'espectador':'espectadores'}</span></div><div class="room-host-row">${playerIdentityMarkup(hostPlayer,'room-host-art')}<span><small>ANFITRIÃO</small><strong>${esc(hostPlayer.name||'Jogador')}</strong></span>${hostPlayer.teamName?`<em>${esc(hostPlayer.teamName)}</em>`:''}</div><div class="room-versus-roster">${side('blue',blue)}<span class="room-versus">VS</span>${side('red',red)}</div>${actions}</article>`;
}
function createDialog(){
  if(hostedRoom()){alert('Você já tem uma sala aberta. Apague-a antes de criar outra.');return}
  if (!duelMode) { openFootballRoomSettings(); return; }
  root.insertAdjacentHTML('beforeend',`<div class="overlay" id="createDialog"><section class="dialog create-dialog-panel" role="dialog" aria-modal="true" aria-labelledby="createTitle"><button class="create-close" id="cancel" aria-label="Voltar às salas"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7"/></svg></button><p class="create-kicker">NOVA PARTIDA</p><h2 id="createTitle">Monte seu confronto</h2><p>Escolha o tamanho dos times. Você será o anfitrião e poderá escolher seu lado na sala.</p><div class="choices">${(duelMode?[1]:[1,2,3,4]).map(n=>`<button class="choice lobby-size-choice ${n===1?'selected':''}" data-count="${n}"><strong>${n} × ${n}</strong><small>${ticMode?'Três em linha':penaltyMode?'Cinco cobranças por lado':n<3?'2 min · campo curto':n===3?'3 min · campo médio':'5 min · campo grande'}</small></button>`).join('')}</div><div class="dialog-actions"><button class="primary create-confirm" id="confirm">Criar sala <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6"/></svg></button></div></section></div>`);
  document.querySelector('#createDialog').style.display='grid';let n=1;
  document.querySelectorAll('[data-count]').forEach(button=>button.onclick=()=>{n=Number(button.dataset.count);document.querySelectorAll('[data-count]').forEach(option=>option.classList.toggle('selected',option===button))});
  document.querySelector('#cancel').onclick=()=>document.querySelector('#createDialog').remove();
  document.querySelector('#confirm').onclick=()=>makeRoom(n);
}
let creatingRoom = false;

function openFootballRoomSettings(edit = false) {
  const id = roomId;
  const current = edit ? roomData : null;
  const existing = current?.config || createMatchConfig({
    teamSize: current?.teamSize ?? 1, durationSeconds: current?.duration, ballModel: current?.ballModel,
  });
  const options = (items, selected) => Object.entries(items).map(([key, label]) =>
    `<option value="${key}" ${String(selected) === key ? 'selected' : ''}>${label}</option>`).join('');
  const dialog = document.createElement('dialog');
  dialog.className = 'solo-field-dialog football-room-dialog';
  dialog.innerHTML = `<form><h2>${edit ? 'Editar partida' : 'Criar sala'}</h2>
    <div class="solo-settings">
      <label>Acesso<select name="access" ${edit ? 'disabled' : ''}>${options({ open: 'Aberta', private: 'Privada por código' }, existing.access)}</select></label>
      <label>Formato<select name="format">${options(soloFormats, existing.format)}</select></label>
      <label>Times<select name="teamSize">${options(Object.fromEntries(TEAM_SIZES.map(size => [size, `${size} × ${size}`])), existing.teamSize)}</select></label>
      <label id="onlineRoomTime"><span>Duração</span><select name="durationSeconds">${options(Object.fromEntries(MATCH_TIMES.map(time => [time, `${time / 60} min`])), existing.durationSeconds)}</select></label>
      <label>Bola<select name="ballModel">${options(ballModels, existing.ballModel)}</select></label>
      <label>Sessão<select name="series">${options({ single: 'Jogo único', bestOfThree: 'Melhor de 3', court: 'Rei da Quadra' }, existing.kingCourt ? 'court' : existing.series)}</select></label>
      <label>Gramado<select name="turf">${options(soloTurfs, existing.field.turf)}</select></label>
      <label>Iluminação<select name="lighting">${options({ day: 'Dia', night: 'Noite' }, existing.field.lighting)}</select></label>
    </div>
    <label><input type="checkbox" name="fillWithBots" ${existing.fillWithBots ? 'checked' : ''}> Preencher vagas com jogadores controlados pelo jogo</label>
    <p role="status"></p>
    <div><button class="secondary" type="button">Cancelar</button><button class="primary" type="submit">${edit ? 'Salvar' : 'Criar sala'}</button></div>
  </form>`;
  const form = dialog.querySelector('form');
  const status = form.querySelector('[role=status]');
  const submit = form.querySelector('[type=submit]');
  const time = form.querySelector('#onlineRoomTime');
  const updateTime = () => {
    time.hidden = !MATCH_FORMATS[form.elements.format.value].configurableTime;
    time.querySelector('span').textContent = form.elements.format.value === 'goldenGoal' ? 'Tempo máximo' : 'Duração';
    const court = form.elements.series.value === 'court';
    form.elements.teamSize.disabled = court;
    form.elements.fillWithBots.disabled = court;
    if (court) {
      form.elements.teamSize.value = '1';
      form.elements.fillWithBots.checked = false;
    }
  };
  updateTime();
  form.elements.format.onchange = updateTime;
  form.elements.series.onchange = updateTime;
  form.querySelector('[type=button]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const values = form.elements;
    const config = createMatchConfig({
      access: values.access.value, teamSize: Number(values.teamSize.value), format: values.format.value,
      durationSeconds: Number(values.durationSeconds.value), ballModel: values.ballModel.value,
      series: values.series.value === 'court' ? 'single' : values.series.value,
      kingCourt: values.series.value === 'court', fillWithBots: values.fillWithBots.checked,
      field: { turf: values.turf.value, lighting: values.lighting.value },
    });
    if (!edit) {
      if (await makeRoom(config.teamSize, submit, status, config)) dialog.close();
      return;
    }
    submit.disabled = true;
    try {
      const result = await runTransaction(ref(db, roomPathFor(id)), room => {
        if (roomId !== id || room?.status !== 'waiting' || room.hostUid !== me.uid || room.seriesResults?.length || room.courtRound) return;
        const players = Object.values(room.players || {});
        if (['blue', 'red'].some(team => players.filter(player => !player.spectator && player.team === team).length > config.teamSize)) return;
        return { ...room, config, teamSize: config.teamSize, duration: config.durationSeconds,
          ballModel: config.ballModel, state: { ...room.state, clock: config.durationSeconds } };
      }, { applyLocally: false });
      if (!result.committed) throw new Error('A sala já começou ou os times excedem o tamanho escolhido.');
      dialog.close();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  };
  document.body.append(dialog);
  dialog.showModal();
}

async function makeRoom(n, button = document.querySelector('#confirm'), status = null, config = null) {
  if (creatingRoom || connectionState !== 'ready' || !auth.currentUser || roomId) return;
  if (hostedRoom()) {
    if (status) resumeHostedFootballRoom();
    else alert('Você já tem uma sala aberta. Apague-a antes de criar outra.');
    return;
  }

  creatingRoom = true;
  button.disabled = true;
  const label = button.textContent;
  if (!status) button.textContent = 'Criando…';
  const roomRef = config?.access === 'private'
    ? ref(db, roomPathFor('p_' + crypto.randomUUID().replaceAll('-', '')))
    : push(ref(db, 'admball/rooms'));
  const duration = config?.durationSeconds ?? (n < 3 ? 120 : n === 3 ? 180 : 300);
  const player = {
    uid: me.uid, name: me.name, teamName: me.teamName, shield: me.shield,
    avatarSvg: me.avatarSvg || null, team: 'blue', spectator: false,
    joinedAt: Date.now(), x: 145, y: 250,
  };
  try {
    await set(roomRef, {
      hostUid: player.uid, hostName: player.name, transport: 'webrtc',
      mode: gameMode, createdAt: Date.now(), teamSize: n, duration, status: 'waiting',
      players: { [player.uid]: player },
      ...(config ? { config, ballModel: config.ballModel } : {}),
      state: { score: [0, 0], clock: duration, ball: { x: 400, y: 250, vx: 0, vy: 0 } },
    });
    document.querySelector('#createDialog')?.remove();
    enterRoom(roomRef.key, true);
    return true;
  } catch (error) {
    const message = status || document.createElement('p');
    if (!status) {
      document.querySelector('#createError')?.remove();
      message.id = 'createError';
      message.className = 'login-error';
      message.setAttribute('role', 'alert');
      button.closest('.dialog')?.append(message);
    }
    message.textContent = 'Não foi possível criar a sala. ' + error.message;
  } finally {
    creatingRoom = false;
    button.disabled = false;
    if (!status) button.textContent = label;
  }
}
let joiningRoom = false;
async function join(id, team, spectator, { quiet = false } = {}) {
  if (joiningRoom || roomId || !auth.currentUser) return;
  const own = hostedRoom();
  if (own && own[0] !== id) {
    alert('Apague sua sala aberta antes de entrar em outra.');
    return;
  }
  if (!spectator && !['blue', 'red'].includes(team)) return;
  joiningRoom = true;
  try {
    const latest = (await get(ref(db, roomPathFor(id)))).val();
    if (!latest || !isPublicRoom(latest) || latest.tournamentId || !matchesMode(latest) || latest.transport !== 'webrtc' || !['waiting', 'playing'].includes(latest.status)) {
      throw new Error('Essa sala já não está disponível.');
    }
    const existing = latest.players?.[me.uid];
    if (!existing) {
      if (!spectator && (latest.status !== 'waiting' || latest.seriesResults?.length)) throw new Error('A partida começou. Você pode entrar como espectador.');
      const count = Object.values(latest.players || {}).filter(p => !p.spectator && p.team === team).length;
      if (!spectator && count >= (latest.teamSize || 1)) throw new Error('Esse time está cheio. Escolha o outro lado.');
      const entry = {
        uid: me.uid, name: me.name, teamName: me.teamName, shield: me.shield,
        avatarSvg: me.avatarSvg || null, team, spectator, joinedAt: Date.now(),
        x: team === 'blue' ? 150 : 650, y: 250,
      };
      await runTransaction(ref(db, `${roomPathFor(id)}/players/${me.uid}`), current => current || entry, { applyLocally: false });
    }
    roomId = id;
    selectedTeam = existing?.team ?? team;
    enterRoom(id, latest.hostUid === me.uid);
    return true;
  } catch (error) {
    if (!quiet) alert('Não foi possível entrar na sala: ' + error.message);
    return false;
  } finally {
    joiningRoom = false;
  }
}
function syncMyAppearance(){if(roomData?.localSolo)return;const current=roomData?.players?.[me.uid];if(!current||appearanceSyncPending)return;const next={name:me.name,teamName:me.teamName,shield:me.shield,avatarSvg:me.avatarSvg||null};if(current.name===next.name&&current.teamName===next.teamName&&JSON.stringify(current.shield||null)===JSON.stringify(next.shield||null)&&current.avatarSvg===(next.avatarSvg||null))return;appearanceSyncPending=true;update(ref(db,`${roomPathFor(roomId)}/players/${me.uid}`),next).catch(()=>{}).finally(()=>{appearanceSyncPending=false})}
let matchTransport, transportRoomId, reconnectTimer;
let matchSequence = 0, receivedSequence = -1, finalizingMatch = null;
let finishRetryAfter = 0;
let roomDisconnect = null;
let movementSequence = 0;
const lastMovement = new Map();
const liveActions = new Map();
const matchInputs = new Map();
const actionTimes = new Map();

function closeMatchTransport() {
  setMatchAudio(false);
  countdownDisplay.textContent = '';
  lastPostSound = -Infinity;
  releaseDirection();
  sprintHeld = false;
  sprintPointerId = null;
  clearTimeout(goalBannerTimer);
  document.querySelector('#goalBanner')?.classList.remove('show');
  seenGoalEventId = null;
  document.querySelector('#coinReveal')?.remove();
  penaltyStage?.stopReplay?.();
  penaltyStage?.avatars?.dispose();
  penaltyStage?.remove();
  penaltyStage = null;
  penaltyChoices.clear();
  selectedPenalty = null;
  document.querySelectorAll('.actor-reaction').forEach(node => node.remove());
  document.querySelector('#reactionMenu')?.setAttribute('hidden', '');
  document.querySelector('#reactionToggle')?.setAttribute('aria-expanded', 'false');
  reactionTimes.clear();
  resetChat();
  clearInterval(reconnectTimer);
  matchTransport?.close();
  matchTransport = null;
  transportRoomId = null;
  receivedSequence = -1;
  matchSequence = 0;
  liveActions.clear();
  matchInputs.clear();
  actionTimes.clear();
  lastMovement.clear();
  pausedTournamentAt = 0;
}

function updateConnectionLabel() {
  const status = document.querySelector(roomData?.status === 'playing' ? '#gameRtcStatus' : '#matchConnection');
  if (!status || !roomData || roomData.status === 'finished') return;
  const hosting = roomData.hostUid === me.uid;
  const players = Object.values(roomData.players || {}).filter(player => player.uid !== me.uid && !player.spectator && !player.bot);
  const pending = hosting ? players.filter(player => !matchTransport?.ready(player.uid)) : [];
  const connected = hosting ? !pending.length : matchTransport?.ready(roomData.hostUid);
  status.textContent = connected ? '' : hosting
    ? 'Conectando: ' + pending.map(player => player.name || 'Jogador').join(', ')
    : 'Conectando ao anfitrião… Se demorar, tente outra rede.';
  const start = document.querySelector('#start');
  if (start) {
    start.disabled = !hasConnectedTeams();
    start.querySelector('span').textContent = pending.length && !start.disabled
      ? 'COMEÇAR COM CONECTADOS' : 'COMEÇAR PARTIDA';
  }
  for (const marker of root.querySelectorAll('[data-connection-uid]')) {
    const ready = hosting ? isPlayerConnected(marker.dataset.connectionUid) : connected;
    marker.classList.toggle('is-pending', !ready);
    marker.setAttribute('aria-label', ready ? 'Conectado' : 'Conectando');
  }
}

function isPlayerConnected(uid) {
  return uid === me.uid || Boolean(matchTransport?.ready(uid));
}

function hasConnectedTeams() {
  if (roomData?.config?.fillWithBots) return true;
  const players = Object.values(roomData?.players || {});
  return ['blue', 'red'].every(team => players.some(player =>
    player.team === team && !player.spectator && isPlayerConnected(player.uid)));
}

function receiveMatchMessage(sender, message) {
  if (!roomData || roomData.status !== 'playing' || !message) return;
  if (roomData.hostUid === me.uid) {
    const player = roomData.players?.[sender];
    if (!player) return;
    if (!duelMode && message.type === 'ping' && Number.isFinite(message.sentAt)) {
      matchTransport?.send(sender, { type: 'pong', sentAt: message.sentAt });
      return;
    }
    if (!duelMode && message.type === 'chat') { relayChat(sender, message.text); return; }
    if (player.spectator) return;
    if (ticMode) {
      if (message.type === 'tic-pick') acceptTicPick(player.team, message.index, message.move);
      return;
    }
    if (penaltyMode) {
      if (message.type === 'penalty-pick') acceptPenaltyPick(player.team, message.round, message.choice);
      return;
    }
    if (message.type === 'input' && Number.isFinite(message.x) && Number.isFinite(message.y)
        && Number.isSafeInteger(message.sequence) && message.sequence > (lastMovement.get(sender) ?? -1)) {
      lastMovement.set(sender, message.sequence);
      const length = Math.max(1, Math.hypot(message.x, message.y));
      matchInputs.set(sender, { x: message.x / length, y: message.y / length, sprint: message.sprint === true, time: performance.now() });
    }
    if (message.type === 'action' && ['shot', 'power'].includes(message.kind)) {
      queueAction(sender, message.kind);
    }
    if (message.type === 'reaction') sendReaction(sender, message.emoji);
    return;
  }
  if (sender === roomData.hostUid && message.type === 'reaction') { showReaction(message.uid, message.emoji); return; }
  if (!duelMode && sender === roomData.hostUid && message.type === 'post-hit') {
    playMatchSound('post');
    return;
  }
  if (!duelMode && sender === roomData.hostUid && message.type === 'chat') {
    showChat(message.uid, message.text);
    return;
  }
  if (!duelMode && sender === roomData.hostUid && message.type === 'pong' && pingSentAt !== null && message.sentAt === pingSentAt) {
    pingMetric.textContent = 'Ping ' + Math.round(performance.now() - pingSentAt) + ' ms';
    pingSentAt = null;
    return;
  }
  if (sender !== roomData.hostUid || message.type !== 'snapshot'
      || !Number.isSafeInteger(message.sequence) || message.sequence <= receivedSequence) return;
  receivedSequence = message.sequence;
  roomData.state = message.state;
  if (!duelMode && message.state.goalEvent?.id && message.state.goalEvent.id !== seenGoalEventId) {
    playMatchSound('goal');
    showGoalCard(message.state.goalEvent);
  }
}

function connectMatch(id) {
  if (transportRoomId === id) return;
  if (!window.RTCPeerConnection) {
    alert('Este navegador não oferece suporte ao WebRTC.');
    return;
  }
  closeMatchTransport();
  transportRoomId = id;
  const signalRef = (uid, part) => ref(db, `${signalPathFor(id)}/${uid}/${part}`);
  matchTransport = createMatchTransport({
    uid: me.uid,
    hostUid: roomData.hostUid,
    signal: {
      watch: (uid, part, listener) => onValue(signalRef(uid, part), snapshot => listener(snapshot.val()),
        error => console.warn('ADMBall: sinalização WebRTC indisponível', error)),
      write: (uid, part, value) => set(signalRef(uid, part), value),
    },
    onMessage: receiveMatchMessage,
    onStatus: () => {
      if (roomData?.tournamentId && roomData.hostUid !== me.uid && !matchTransport?.ready(roomData.hostUid)) {
        receivedSequence = -1;
        selectedPenalty = null;
      }
      if (roomData?.hostUid === me.uid) {
        for (const id of lastMovement.keys()) if (!matchTransport?.ready(id)) lastMovement.delete(id);
      }
      updateConnectionLabel();
    },
  });
  reconnectTimer = setInterval(() => {
    if (roomId === id && roomData?.status !== 'finished') {
      matchTransport.sync(Object.values(roomData.players || {}).filter(player => !player.bot).map(player => player.uid));
      updateConnectionLabel();
    }
  }, 2000);
}

async function sharePenaltyAvatar(id, uid) {
  try {
    const snapshot = await get(ref(db, `users/${uid}/avatarConfig`));
    if (roomId !== id || me?.uid !== uid) return;
    const config = snapshot.val();
    await runTransaction(ref(db, `${roomPathFor(id)}/players/${uid}`), current => {
      if (!current || roomId !== id || me?.uid !== uid) return;
      if (JSON.stringify(current.avatarConfig ?? null) === JSON.stringify(config)) return;
      const next = { ...current };
      if (config) next.avatarConfig = config;
      else delete next.avatarConfig;
      return next;
    });
  } catch {
    // A profile read or appearance update can fail without affecting play.
  }
}

function enterRoom(id, isHost = rooms[id]?.hostUid === me.uid, isTournament = false) {
  roomId = id;
  stopRoom?.();
  cancelRoomDisconnect();
  let avatarRequested = false;
  stopRoom = onValue(ref(db, roomPathFor(id)), snapshot => {
    const next = snapshot.val();
    if (!next) {
      returnToRoomList();
      if (!leavingRoom) alert(isTournament ? 'O confronto não está disponível.' : 'O anfitrião encerrou a sala.');
      return;
    }
    if (next.status === 'playing' && roomData?.status === 'playing' && transportRoomId === id) {
      next.state = roomData.state;
    } else if (isTournament && next.status === 'playing' && next.hostUid === me.uid &&
        next.state?.until && next.state.phase !== 'finished') {
      const savedAt = next.state.tournamentSavedAt ?? next.startedAt;
      next.state.until = Date.now() + Math.max(0, next.state.until - savedAt);
    }
    roomData = next;
    if (next.status === 'finished') {
      if (!duelMode && !isTournament) void recordHumanResult(id, next);
      stopRoom?.();
      stopRoom = null;
      if (!next.temporaryResult || next.hostUid !== me.uid) cancelRoomDisconnect();
      closeMatchTransport();
      const onReturn = !duelMode && !isTournament ? () => {
        if (roomId !== id) return;
        root.style.display = 'block';
        showRoom();
        root.querySelector('#back')?.focus();
      } : returnToRoomList;
      if (penaltyMode || ticMode) {
        cancelAnimationFrame(raf);
        raf = 0;
        document.querySelector('#game').style.display = 'none';
        showMatchResult(next, onReturn);
      } else void showEndSequence(next, onReturn);
      return;
    }
    else if (next.transport === 'webrtc') {
      connectMatch(id);
      matchTransport?.sync(Object.values(next.players || {}).filter(player => !player.bot).map(player => player.uid));
    }
    if (penaltyMode && !avatarRequested && next.players?.[me.uid] && !next.players[me.uid].spectator) {
      avatarRequested = true;
      void sharePenaltyAvatar(id, me.uid);
    }
    syncMyAppearance();
    if (next.status === 'playing') showGame();
    else {
      if (raf) {
        matchInputs.clear();
        liveActions.clear();
        actionTimes.clear();
        document.querySelector('#goalBanner')?.classList.remove('show');
        document.querySelector('#coinReveal')?.remove();
      }
      setMatchAudio(false);
      cancelAnimationFrame(raf);
      raf = 0;
      document.querySelector('#game').style.display = 'none';
      root.style.display = 'block';
      showRoom();
    }
    updateConnectionLabel();
  }, error => {
    if (roomId !== id || leavingRoom) return;
    returnToRoomList();
    alert(isPrivateRoomId(id) ? 'A sala privada foi encerrada ou o acesso expirou.' : error.message);
  });
  if (!isTournament) armRoomDisconnect(id, isHost);
}

function armRoomDisconnect(id, host) {
  const roomPath = roomPathFor(id);
  const paths = host ? [signalPathFor(id), roomPath] : [`${roomPath}/players/${me.uid}`];
  const operations = paths.map(path => onDisconnect(ref(db, path)));
  roomDisconnect = { id, operations };
  for (const operation of operations) {
    operation.remove().catch(error => console.warn('ADMBall: falha ao registrar saída', error));
  }
}

function cancelRoomDisconnect() {
  const operations = roomDisconnect?.operations || [];
  roomDisconnect = null;
  const cancelled = Promise.all(operations.map(operation => operation.cancel()));
  cancelled.catch(error => console.warn('ADMBall: falha ao cancelar saída automática', error));
  return cancelled;
}
function showRoom(){
  const players=Object.values(roomData.players||{}),blue=players.filter(p=>!p.spectator&&p.team==='blue'),red=players.filter(p=>!p.spectator&&p.team==='red'),spectators=players.filter(p=>p.spectator),cap=roomData.teamSize||1,waiting=roomData.status==='waiting',host=roomData.hostUid===me.uid,ready=blue.length>0&&red.length>0;
  const hostName=roomData.players?.[roomData.hostUid]?.name||roomData.hostName||'Jogador',durationOptions=[120,180,300],defaultDuration=cap<3?120:cap===3?180:300,duration=durationOptions.includes(Number(roomData.duration))?Number(roomData.duration):defaultDuration;
  const tournamentMatch = Boolean(roomData.tournamentId);
  const compactLobby = !duelMode && waiting && !tournamentMatch;
  const myPlayer=roomData.players?.[me.uid],teamAction=(team,members)=>{if(!waiting)return '';const onTeam=!myPlayer?.spectator&&myPlayer?.team===team;if(onTeam)return `<button class="team-select team-select-${team}" disabled>VOCÊ ESTÁ NESTE TIME</button>`;if(tournamentMatch)return '';if(members.length>=cap)return '<p class="team-full" role="status">TIME COMPLETO</p>';return `<button class="team-select team-select-${team}" data-switch-team="${team}">ENTRAR NO ${team==='blue'?'AZUL':'VERMELHO'}</button>`};
  root.classList.add('in-room');
  root.innerHTML=`<section class="room-lobby-screen${compactLobby ? ' room-lobby-compact' : ''}" aria-label="Lobby da partida">
    <header class="lobby-topbar"><button id="back" class="lobby-back" aria-label="Voltar às salas"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7"/></svg><span>Salas</span></button><div class="lobby-brand"><span class="lobby-brand-mark">A</span><span><strong>ADMBall</strong><small>LOBBY DA PARTIDA</small></span></div><div class="lobby-live"><i></i>${waiting?'SALA ABERTA':'PARTIDA ENCERRADA'}</div></header>
    <main class="lobby-content"><div class="lobby-heading"><div><p class="lobby-host">ANFITRIÃO · ${esc(hostName)}</p><h1>${roomData.status==='finished'?'Resultado da partida':'Escolha seu time'}</h1>${waiting ? '' : finalScoreMarkup()}</div><div class="lobby-match-meta"><div><small>FORMATO</small><strong>${cap} × ${cap}</strong></div><div class="lobby-duration-meta"><small>DURAÇÃO</small>${ticMode?' <strong>Três em linha</strong>':penaltyMode?' <strong>5 cobranças</strong>':host&&waiting?`<select class="duration-select" id="roomDuration" aria-label="Duração da partida">${durationOptions.map(seconds=>`<option value="${seconds}" ${duration===seconds?'selected':''}>${seconds/60} min</option>`).join('')}</select>`:`<strong>${Math.ceil(duration/60)} min</strong>`}</div></div></div>
      ${!duelMode && waiting ? matchOptions(host) : ''}
      <div class="battle-grid"><section class="team-panel team-blue-panel"><header><div><small>TIME</small><h2>Azul</h2></div><span class="team-count">${blue.length}<i>/ ${cap}</i></span></header><div class="player-slots">${teamSlots('blue')}</div>${teamAction('blue',blue)}</section>
      <div class="versus-mark" aria-label="contra"><span>VS</span></div>
      <section class="team-panel team-red-panel"><header><div><small>TIME</small><h2>Vermelho</h2></div><span class="team-count">${red.length}<i>/ ${cap}</i></span></header><div class="player-slots">${teamSlots('red')}</div>${teamAction('red',red)}</section></div>
      <div class="lobby-spectators"><div class="spectator-heading"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-4 2.8-6 6.5-6s6 2 6.5 6m2-10a3 3 0 0 0 0-5m1 9c2.4.8 3.7 2.6 4 5"/></svg><span><strong>Arquibancada</strong><small>${spectators.length?`${spectators.length} assistindo`:'Assista à partida ao vivo'}</small></span></div><div class="spectator-list">${spectators.map(spectatorAvatar).join('')||'<span class="spectator-empty">Ainda sem espectadores</span>'}</div></div>
    </main>
    <footer class="lobby-footer"><div class="lobby-ready-copy"><span class="ready-light ${ready?'ready':''}"></span><span><strong>${!waiting?'Placar final':ready?'Os dois times estão em campo':'Falta alguém no time adversário'}</strong><small>${waiting&&ready?'O anfitrião pode iniciar a partida':`${blue.length} no azul · ${red.length} no vermelho`}</small></span></div>${host&&waiting?`<button class="lobby-start" id="start" ${ready?'':'disabled'}><span>COMEÇAR PARTIDA</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6"/></svg></button>`:`<span class="host-wait">${waiting?'Aguardando o anfitrião iniciar':'Partida encerrada'}</span>`}</footer>
  </section>`;
  document.querySelector('#back').onclick = leaveRoom;
  if (!duelMode && waiting && !tournamentMatch) {
    const options = root.querySelector('.room-match-options');
    const config = roomData.config;
    if (options && config) {
      const model = Object.hasOwn(ballModels, config.ballModel) ? config.ballModel : 'classic';
      options.innerHTML = `<label><span>Bola</span><span class="ball-preview" data-ball-model="${model}" aria-hidden="true"></span><strong>${ballModels[model]}</strong></label>
        <label><span>Cara ou coroa</span>${coinImage(roomData.coinPick || 'Cara')}
        ${host ? '<select id="coinPick"><option>Cara</option><option>Coroa</option></select>' : `<strong>${roomData.coinPick === 'Coroa' ? 'Coroa' : 'Cara'}</strong>`}</label>
        <small>${config.kingCourt ? 'Rei da Quadra' : config.series === 'bestOfThree' ? 'Melhor de 3' : 'Jogo único'}${config.fillWithBots ? ' · Vagas com IA' : ''}</small>`;
      root.querySelector('.lobby-match-meta strong').textContent += ` · ${soloFormats[config.format] || 'Normal'}`;
      const coinSelect = options.querySelector('#coinPick');
      if (coinSelect) coinSelect.value = roomData.coinPick || 'Cara';
      const duration = root.querySelector('.lobby-duration-meta');
      duration.innerHTML = config.format === 'firstToThree'
        ? '<small>META</small><strong>3 gols</strong>'
        : `<small>${config.format === 'goldenGoal' ? 'TEMPO MÁXIMO' : 'DURAÇÃO'}</small><strong>${fmt(config.durationSeconds)}</strong>`;
    }
    const series = roomData.seriesResults || [];
    if (series.length) {
      const summary = document.createElement('p');
      summary.className = 'status';
      summary.textContent = series.map((score, index) => `Jogo ${index + 1}: Azul ${score[0]} × ${score[1]} Vermelho`).join(' · ');
      options?.append(summary);
      root.querySelectorAll('[data-switch-team]').forEach(button => { button.disabled = true; });
    }
    if (config?.kingCourt && options) {
      const queue = courtQueue(roomData.players);
      const summary = document.createElement('p');
      summary.className = 'court-status';
      const previous = roomData.courtResult;
      const score = previous?.score;
      summary.textContent = (score ? `Último duelo: ${score[0]} × ${score[1]} · ` : '')
        + (previous?.challengerName ? `${previous.challengerName} entrou · ` : '')
        + (queue.length ? 'Fila: ' + queue.map(player => player.name).join(', ') : 'Fila vazia');
      options.append(summary);
      if (myPlayer?.spectator) options.append(makeQueueButton());
    }
    if (host && options && !series.length) {
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'secondary';
      edit.textContent = 'Editar partida';
      edit.onclick = () => openFootballRoomSettings(true);
      if (!roomData.courtRound) options.append(edit);
    }
    if (host) {
      const invitePlayers = document.createElement('button');
      invitePlayers.type = 'button';
      invitePlayers.className = ready || config?.fillWithBots ? 'secondary' : 'primary';
      invitePlayers.textContent = 'Convidar jogadores';
      invitePlayers.onclick = () => openSocialDialog(true);
      root.querySelector('.lobby-footer').insertBefore(invitePlayers, root.querySelector('#start'));
    }
    if (host && options && isPrivateRoomId(roomId)) {
      const invite = document.createElement('button');
      invite.type = 'button';
      invite.className = 'secondary';
      invite.textContent = 'Código de convite';
      invite.onclick = () => {
        const code = document.createElement('dialog');
        code.className = 'solo-field-dialog';
        code.innerHTML = '<form method="dialog"><h2>Código de convite</h2><p>Envie o código a quem você quer convidar.</p><input readonly aria-label="Código de convite"><button class="primary">Fechar</button></form>';
        code.querySelector('input').value = roomId;
        code.querySelector('input').onfocus = event => event.currentTarget.select();
        code.addEventListener('close', () => code.remove(), { once: true });
        document.body.append(code);
        code.showModal();
      };
      options.append(invite);
    }
    if (host && config?.fillWithBots) {
      const start = root.querySelector('#start');
      if (start) start.disabled = false;
    }
    if (isPrivateRoomId(roomId)) root.querySelector('.lobby-live').innerHTML = '<i></i>Sala privada';
    const content = root.querySelector('.lobby-content');
    const teams = document.createElement('div');
    teams.className = 'lobby-lineups';
    teams.append(content.querySelector('.battle-grid'), content.querySelector('.lobby-spectators'));
    const sidebar = document.createElement('aside');
    sidebar.className = 'lobby-rule-panel';
    sidebar.innerHTML = '<h2>Partida</h2>';
    sidebar.append(content.querySelector('.lobby-match-meta'));
    if (options) sidebar.append(options);
    content.replaceChildren(teams, sidebar);
    const readyCopy = root.querySelector('.lobby-ready-copy strong');
    readyCopy.textContent = ready ? 'Os dois times estão em campo'
      : host && config?.fillWithBots ? 'As vagas podem ser preenchidas com IA'
        : !blue.length && !red.length ? 'Aguardando jogadores nos dois times'
          : `Aguardando 1 jogador no ${blue.length ? 'vermelho' : 'azul'}`;
  }
  if (!duelMode) {
    const status = root.querySelector('.lobby-live');
    const tools = document.createElement('div');
    tools.className = 'lobby-control-tools';
    status.replaceWith(tools);
    const controls = makeControlSettingsButton('lobbyControlSettings');
    if (compactLobby) controls.insertAdjacentHTML('beforeend', '<span>Controles</span>');
    tools.append(status, controls);
  }
  if (tournamentMatch) {
    document.querySelector('#back span').textContent = 'Chave';
    document.querySelector('#back').setAttribute('aria-label', 'Voltar à chave');
    const heading = root.querySelector('.lobby-heading h1');
    if (heading) heading.textContent = 'Confronto do campeonato';
  }
  document.querySelectorAll('[data-switch-team]').forEach(button=>button.onclick=()=>switchTeam(button.dataset.switchTeam));
  document.querySelector('#roomDuration')?.addEventListener('change',event=>updateRoomDuration(Number(event.currentTarget.value),event.currentTarget));
  root.querySelector('#ballModel')?.addEventListener('change', changeMatchOption);
  root.querySelector('#coinPick')?.addEventListener('change', changeMatchOption);
  root.querySelector('#start')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await startMatch(roomData.coinPick || 'Cara');
    } catch (error) {
      alert('Não foi possível iniciar a partida: ' + error.message);
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  });
  const status = document.createElement('small');
  status.id = 'matchConnection';
  status.setAttribute('role', 'status');
  root.querySelector('.lobby-ready-copy > span:last-child')?.append(status);
}

function makeQueueButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary';
  button.id = 'courtQueueToggle';
  const queued = Number.isFinite(roomData.players?.[me.uid]?.courtQueuedAt);
  button.textContent = queued ? 'Sair da fila' : 'Entrar na fila';
  button.onclick = async () => {
    button.disabled = true;
    const id = roomId;
    try {
      await runTransaction(ref(db, `${roomPathFor(id)}/players/${me.uid}`), player => {
        if (!player?.spectator || roomId !== id || !roomData.config?.kingCourt) return;
        return { ...player, courtQueuedAt: queued ? null : Date.now() };
      }, { applyLocally: false });
    } catch {
      alert('Não foi possível atualizar sua posição na fila.');
    } finally {
      button.disabled = false;
    }
  };
  return button;
}
async function updateRoomDuration(seconds,control){
  if(![120,180,300].includes(seconds)||roomData.hostUid!==me.uid||roomData.status!=='waiting')return;
  control.disabled=true;
  try{
    const latest=(await get(ref(db,roomPathFor(roomId)))).val();
    if(!latest||latest.hostUid!==me.uid||latest.status!=='waiting')throw new Error('A sala já começou; o tempo não pode mais ser alterado.');
    await update(ref(db,roomPathFor(roomId)),{duration:seconds,'state/clock':seconds});
  }catch(error){alert(error.message||'Não foi possível salvar o tempo da partida.');if(control.isConnected)control.value=String(durationOptionsForRoom())}
  finally{if(control.isConnected)control.disabled=false}
}
function durationOptionsForRoom(){const cap=roomData?.teamSize||1;return roomData?.duration||((cap<3?2:cap===3?3:5)*60)}
function teamSlots(team){
  const members=Object.values(roomData.players||{}).filter(p=>!p.spectator&&p.team===team).sort((a,b)=>Number(b.uid===roomData.hostUid)-Number(a.uid===roomData.hostUid)),slots=members.map(p=>`<div class="lobby-player ${p.uid===me.uid?'is-you':''}">${playerIdentityMarkup(p,'lobby-player-art')}<span class="lobby-player-copy"><strong>${esc(p.name||'Jogador')}${p.uid===me.uid?'<i>VOCÊ</i>':''}${p.uid===roomData.hostUid?'<i class="host-tag">HOST</i>':''}</strong><small>${esc(p.teamName||'Time sem nome')}</small></span><i class="lobby-connected" data-connection-uid="${esc(p.uid)}" aria-label="Conectando"></i></div>`);
  for(let i=members.length;i<(roomData.teamSize||1);i+=1)slots.push('<div class="lobby-player vacant"><span class="lobby-crest vacancy-mark">+</span><span class="lobby-player-copy"><strong>Vaga aberta</strong><small>Aguardando jogador</small></span></div>');
  return slots.join('');
}
async function switchTeam(team){
  if(roomData.status!=='waiting'||roomData.seriesResults?.length||!['blue','red'].includes(team))return;
  try{const latest=(await get(ref(db,roomPathFor(roomId)))).val(),players=latest?.players||{},mine=players[me.uid],count=Object.values(players).filter(p=>p&&!p.spectator&&p.team===team&&p.uid!==me.uid).length;if(latest?.status!=='waiting'){alert('A sala já começou; os times estão fechados.');return}if(count>=(latest.teamSize||1)){alert(`O time ${team==='blue'?'Azul':'Vermelho'} acabou de ficar completo.`);return}await runTransaction(ref(db,`${roomPathFor(roomId)}/players/${me.uid}`),current=>({...current,...mine,uid:me.uid,name:me.name,teamName:me.teamName,shield:me.shield,avatarSvg:me.avatarSvg||null,team,spectator:false,joinedAt:current?.joinedAt||mine?.joinedAt||Date.now(),x:team==='blue'?145:655,y:250}));}
  catch(error){alert('Não foi possível trocar de time: '+error.message)}
}
const COIN_TOSS_MS = 2800;
const coinArt = {
  Cara: '<path d="M16 25c0-4 3-6 5-7-2-2-3-4-3-7 0-5 3-8 8-8 4 0 7 3 7 7l3 4-3 1c0 4-2 6-5 7 5 2 8 5 8 9H13z"/>',
  Coroa: '<path d="M10 10l9 7 5-10 5 10 9-7-4 17H14zm5 20h18v3H15z"/>',
};

function coinImage(face) {
  return `<span class="coin-medal" aria-hidden="true"><svg viewBox="0 0 48 38">${coinArt[face]}</svg></span>`;
}

const ballModels = {
  classic: 'Clássica', aurora: 'Aurora', velocity: 'Velocity',
  branca: 'Branca', dourada: 'Dourada', amarela: 'Amarela', tricolor: 'Tricolor',
};

function selectedBall() {
  return Object.hasOwn(ballModels, roomData.ballModel) ? roomData.ballModel : 'classic';
}

function matchOptions(host) {
  const model = selectedBall();
  const pick = roomData.coinPick === 'Coroa' ? 'Coroa' : 'Cara';
  const ball = host
    ? '<select id="ballModel">' + Object.entries(ballModels).map(([key, name]) =>
        '<option value="' + key + '"' + (key === model ? ' selected' : '') + '>' + name + '</option>').join('') + '</select>'
    : '<strong>' + ballModels[model] + '</strong>';
  const coin = host
    ? '<select id="coinPick"><option>Cara</option><option' + (pick === 'Coroa' ? ' selected' : '') + '>Coroa</option></select>'
    : '<strong>' + pick + '</strong>';
  return '<div class="room-match-options"><label><span>Bola</span><span class="ball-preview" data-ball-model="' + model
    + '" aria-hidden="true"></span>' + ball + '</label><label><span>Cara ou coroa</span>' + coinImage(pick) + coin + '</label></div>';
}

async function changeMatchOption(event) {
  const control = event.currentTarget;
  const id = roomId;
  control.disabled = true;
  try {
    await update(ref(db, roomPathFor(id)), { [control.id]: control.value });
  } catch (error) {
    alert('Não foi possível salvar a opção: ' + error.message);
    if (roomId === id && roomData?.status === 'waiting') showRoom();
  } finally {
    control.disabled = false;
  }
}

function finalScoreMarkup() {
  const [blue = 0, red = 0] = roomData.state?.score || [];
  return '<p class="lobby-final-score">Azul ' + Number(blue) + ' × ' + Number(red) + ' Vermelho</p>';
}

function spectatorAvatar(player) {
  const avatar = avatarImageUrl(player);
  const name = esc(player.name || 'Jogador');
  return avatar
    ? '<img class="spectator-avatar" src="' + avatar + '" alt="' + name + '" title="' + name + '">'
    : '<span class="spectator-avatar" role="img" aria-label="' + name + '" title="' + name + '">'
        + esc((player.name || 'J').trim().slice(0, 1).toUpperCase()) + '</span>';
}

function paintSpectators() {
  const spectators = Object.values(roomData.players || {}).filter(player => player.spectator);
  const list = document.querySelector('#matchSpectators');
  list.hidden = !spectators.length;
  list.innerHTML = spectators.map(spectatorAvatar).join('');
}

async function startMatch(pick) {
  if (!roomData || roomData.hostUid !== me.uid || roomData.status !== 'waiting') return;
  const players = Object.values(roomData.players || {}).filter(player => !player.spectator);
  if (!roomData.config?.fillWithBots && !['blue', 'red'].every(team => players.some(player => player.team === team))) {
    alert('É preciso ter um jogador em cada time.');
    return;
  }
  if (!hasConnectedTeams()) {
    alert('Aguarde pelo menos um jogador conectado em cada time.');
    return;
  }
  const pending = players.filter(player => !isPlayerConnected(player.uid));
  if (pending.length && !confirm(
    'Ainda conectando: ' + pending.map(player => player.name || 'Jogador').join(', ')
    + '. Começar mesmo assim? Eles poderão jogar assim que conectarem.'
  )) return;
  const id = roomId;
  const coinFace = crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? 'Cara' : 'Coroa';
  const startedAt = Date.now();
  const duel = duelMode ? (ticMode ? newTicTacToe() : newShootout(startedAt)) : null;
  finishRetryAfter = 0;
  penaltyChoices.clear();
  const result = await runTransaction(ref(db, roomPathFor(id)), current => {
    if (roomId !== id || current?.hostUid !== me.uid || current.status !== 'waiting') return;
    const roster = Object.values(current.players || {}).filter(player => !player.spectator);
    const cap = current.teamSize || 1;
    const ready = ['blue', 'red'].every(team => {
      const members = roster.filter(player => player.team === team);
      return members.length <= cap && (current.config?.fillWithBots || members.some(player => isPlayerConnected(player.uid)));
    });
    if (!ready) return;
    if (duel && roster.length !== 2) return;
    if (duel) return { ...current, status: 'playing', startedAt, state: duel };
    const hostTeam = current.players[me.uid].team;
    const kickoffTeam = coinFace === pick ? hostTeam : otherTeam(hostTeam);
    const kickoffAt = startedAt + COIN_TOSS_MS;
    const lineups = current.config?.fillWithBots ? fillBotSlots(current.players, cap) : current.players;
    const lineup = activeLineup(lineups);
    const previous = current.humanSession;
    const rules = rulesSignature(current.config);
    const incomplete = lineup.length !== cap * 2 ||
      lineup.some(player => player.bot || !isPlayerConnected(player.uid)) ||
      Boolean(previous && (previous.incomplete || previous.rules !== rules || !sameLineup(previous.lineup, lineup)));
    return {
      ...current, players: lineups, status: 'playing', startedAt: kickoffAt, endsAt: kickoffAt + current.duration * 1000,
      ...(current.config?.fillWithBots ? {
        usedBots: Boolean(current.usedBots || Object.values(lineups).some(player => player.bot)),
      } : {}),
      ...(!current.tournamentId ? { humanSession: {
        lineup: previous?.lineup ?? lineup, rules: previous?.rules ?? rules,
        startedAt: previous?.startedAt ?? kickoffAt, incomplete,
      } } : {}),
      state: {
        positions: kickoff(lineups, fieldMode(current.config?.field?.size ?? current.teamSize), kickoffTeam),
        ball: { x: 0, y: 0, vx: 0, vy: 0 },
        score: [0, 0], coinFace, countdown: 3, kickoffTeam, kickoffTime: 7, clock: current.duration,
        tracksPlayerGoals: true,
      },
    };
  }, { applyLocally: false });
  if (!result.committed && roomId === id && roomData?.status === 'waiting') {
    throw new Error('Confira o limite de vagas e se há jogadores conectados nos dois times.');
  }
}
function showGame(){if(ticMode){showTicGame();return}if(penaltyMode){showPenaltyGame();return}root.style.display='none';const g=document.querySelector('#game');g.style.display='block';g.classList.toggle('spectating',!!roomData.players?.[me.uid]?.spectator);prepareGameScene();paintSpectators();g.dataset.ballModel = selectedBall();if(!raf){setMatchAudio(true);last=0;frames=fpsSince=accumulator=goalPause=0;latestTouch=null;lastWrite=0;raf=requestAnimationFrame(tick)}const goal=roomData.state?.goalEvent;if(goal?.id&&goal.id!==seenGoalEventId){showGoalCard(goal)}document.querySelector('#clock').textContent=fmt(Math.ceil(roomData.state?.clock ?? roomData.duration));updateScoreboard(roomData.state?.score);updateScoreIdentities();
  g.querySelector('#courtQueueToggle')?.remove();
  if (roomData.config?.kingCourt && roomData.players?.[me.uid]?.spectator) g.querySelector('.game-topbar').append(makeQueueButton());
}
function fmt(n){return `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`}
function currentFootballField() {
  return fieldMode(roomData.config?.field?.size ?? roomData.teamSize);
}
function prepareGameScene(){
  const pitch=document.querySelector('.pitch');if(!pitch)return;let scene=pitch.querySelector('.pitch-scene');
  pitch.closest('.game').classList.toggle('online-football', !roomData.localSolo);
  if (!scene) {
    scene = document.createElement('div');
    scene.className = 'pitch-scene physical-pitch';
    scene.id = 'pitchScene';
    while (pitch.firstChild) scene.append(pitch.firstChild);
    const aim = document.createElement('span');
    aim.id = 'shotGuide';
    aim.hidden = true;
    aim.setAttribute('aria-hidden', 'true');
    aim.innerHTML = '<i></i>';
    scene.append(aim);
    pitch.append(scene);
  }
  const mode = currentFootballField();
  const appearance = roomData.config?.field || {};
  const key = [mode.width, appearance.turf, appearance.lighting].join(':');
  if (scene.dataset.mode !== key) {
    scene.dataset.mode = key;
    drawPitch(scene.querySelector('svg'), mode, appearance);
  }
  if(!document.querySelector('.goal-banner')){const banner=document.createElement('div');banner.className='goal-banner';banner.id='goalBanner';banner.setAttribute('aria-live','polite');document.querySelector('#game').append(banner)}
  if (!raf) { cameraSize = null; applyCamera(null, 0); }
}

let cameraSize;
window.addEventListener('resize', () => { cameraSize = null; });
function applyCamera(position, dt) {
  const scene = document.querySelector('#pitchScene');
  if (!scene) return;
  const bounds = pitchBounds(currentFootballField());
  if (!cameraSize) {
    const viewport = scene.parentElement;
    const spectator = document.querySelector('#game').classList.contains('spectating');
    const frameX = spectator ? 1.33 : 1.10;
    const frameY = spectator ? 1.584 : 1.15;
    const fit = Math.min(viewport.clientWidth / (bounds.width * frameX),
      viewport.clientHeight / (bounds.height * frameY));
    scene.style.width = bounds.width * fit + 'px';
    scene.style.height = bounds.height * fit + 'px';
    cameraSize = { width: scene.offsetWidth, height: scene.offsetHeight };
  }
  const { width, height } = cameraSize;
  const teamSize = roomData.config?.teamSize ?? roomData.teamSize;
  const extraZoom = teamSize === 4 ? .14 : teamSize === 3 ? .10 : 0;
  cameraScale = position ? (width < 850 ? 1.45 : 1.22) + extraZoom : 1;
  const maxX = (cameraScale - 1) * width / 2;
  const maxY = (cameraScale - 1) * height / 2;
  const targetX = position ? (-position.x / bounds.width) * width * cameraScale : 0;
  const targetY = position ? (-position.y / bounds.height) * height * cameraScale : 0;
  const blend = dt ? 1 - Math.exp(-dt * 9) : 1;
  cameraX += (Math.max(-maxX, Math.min(maxX, targetX)) - cameraX) * blend;
  cameraY += (Math.max(-maxY, Math.min(maxY, targetY)) - cameraY) * blend;
  scene.style.transform = `translate(-50%, -50%) translate(${cameraX}px, ${cameraY}px) scale(${cameraScale})`;
}
function escapeHtml(value){return String(value||'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))}
function updateScoreboard([blue, red] = [0, 0]) {
  document.querySelector('#scoreBlue').textContent = blue;
  document.querySelector('#scoreRed').textContent = red;
}

function updateScoreIdentities() {
  const players = Object.values(roomData.players || {}).filter(player => !player.spectator);
  for (const [team, id] of [['blue', 'scoreBlueIdentity'], ['red', 'scoreRedIdentity']]) {
    const target = document.getElementById(id);
    const club = roomData.soloClubs?.[team];
    const player = club || (roomData.teamSize === 1 ? players.find(member => member.team === team) : null);
    const label = teamLabel(team);
    const name = player?.teamName || player?.name || label;
    if (websitePenalty) {
      const signature = JSON.stringify([name, player?.shield]);
      if (target._scoreIdentity !== signature) {
        target._scoreIdentity = signature;
        const crest = player?.shield ? shieldMarkup(player, 'score-crest') : '';
        target.innerHTML = crest + `<span class="penalty-team-name">${esc(name)}</span>`;
      }
    } else target.innerHTML = (player?.shield && shieldMarkup(player, 'score-crest')) || label;
    target.setAttribute('aria-label', name);
    target.title = name;
  }
}

function showGoalCard(event) {
  seenGoalEventId = event.id;
  const banner = document.querySelector('#goalBanner');
  if (!banner) return;
  const players = roomData?.players || {};
  const scorer = players[event.scorerUid], assist = players[event.assistUid];
  const team = event.team === 'red' ? 'red' : 'blue';
  const avatar = scorer && avatarImageUrl(scorer);
  const face = avatar ? `<img class="goal-avatar" src="${avatar}" alt="">`
    : scorer?.shield ? shieldMarkup(scorer, 'goal-avatar goal-crest') : '';
  const name = scorer?.name || soloSideName(roomData, team);
  const tally = (roomData.state?.score || [0, 0]).join(' — ');
  banner.className = `goal-banner ${team}`;
  banner.innerHTML = `<div class="goal-flash"><span class="goal-kicker">${event.ownGoal ? 'GOL CONTRA' : 'GOL'}</span><strong>${event.ownGoal ? 'Ponto para o adversário' : 'GOOOL!'}</strong></div>
    <div class="goal-row">${face}<div class="goal-copy"><strong>${escapeHtml(name)}</strong>
    ${assist && !event.ownGoal ? `<small>Assistência · ${escapeHtml(assist.name || 'Jogador')}</small>` : ''}
    </div><span class="goal-tally">${escapeHtml(tally)}</span></div>`;
  clearTimeout(goalBannerTimer);
  requestAnimationFrame(() => banner.classList.add('show'));
  goalBannerTimer = setTimeout(() => banner.classList.remove('show'), 2500);
}

function showFullTimeCard(match) {
  const banner = document.querySelector('#goalBanner');
  if (!banner) return;
  const [blue, red] = finalScore(match);
  const winner = blue === red ? 'Empate' : `${soloSideName(match, blue > red ? 'blue' : 'red')} venceu`;
  banner.className = 'goal-banner final';
  banner.innerHTML = `<div class="goal-flash"><span class="goal-kicker">APITO FINAL</span><strong>Partida encerrada</strong></div>
    <div class="goal-row final-score-row"><span class="final-team blue">${esc(soloSideName(match, 'blue'))} <b>${blue}</b></span>
      <span class="final-score-divider">—</span><span class="final-team red">${esc(soloSideName(match, 'red'))} <b>${red}</b></span></div>
    <div class="final-winner">${escapeHtml(winner)}</div>`;
  clearTimeout(goalBannerTimer);
  requestAnimationFrame(() => banner.classList.add('show'));
  goalBannerTimer = setTimeout(() => banner.classList.remove('show'), 2600);
}

let endSequenceRoom = null;
async function showEndSequence(match, onReturn) {
  const sequenceId = match.localSolo ? match : roomId || String(match.finishedAt);
  if (endSequenceRoom === sequenceId || document.querySelector('#matchResult')) return;
  endSequenceRoom = sequenceId;
  cancelAnimationFrame(raf);
  raf = 0;
  setMatchAudio(false);
  const game = document.querySelector('#game');
  root.style.display = 'none';
  game.style.display = 'block';
  game.classList.add('is-ending');
  updateScoreboard(finalScore(match));
  showFullTimeCard(match);
  await new Promise(resolve => setTimeout(resolve, 2200));
  if (endSequenceRoom !== sequenceId) return;
  document.querySelector('#goalBanner')?.classList.remove('show');
  game.style.display = 'none';
  game.classList.remove('is-ending');
  showMatchResult(match, onReturn);
}

let frames = 0, fpsSince = 0, accumulator = 0, goalPause = 0, lastPostSound = -Infinity;
let latestTouch = null, lastInputSend = 0;
let sprintHeld = false;

function queueAction(uid, kind) {
  if (roomData.pausedAt != null || Date.now() < roomData.startedAt || !canKick(roomData.state, uid, kind)) return;
  const now = performance.now();
  if (now - (actionTimes.get(uid) ?? -Infinity) < 130) return;
  actionTimes.set(uid, now);
  liveActions.set(uid, { kind, frames: 1 });
}

function tick(t) {
  raf = requestAnimationFrame(tick);
  if (leavingRoom || roomData?.status !== 'playing' || roomData.pausedAt != null) return;
  if (roomData.localSolo) t -= roomData.pausedDuration ?? 0;
  if (roomData.config && !roomData.localSolo && finalizingMatch === roomId) {
    last = t;
    return;
  }
  if (tournamentWaiting()) { last = t; return; }
  const dt = last ? Math.min((t - last) / 1000, .083) : 0;
  last = t;
  const { players, state, hostUid } = roomData;
  const mine = players[me.uid];
  const playing = mine && !mine.spectator;
  const mode = currentFootballField();
  updatePing(t, hostUid);
  const tossing = paintCoinToss(state);
  if (tossing) {
    kickButton.disabled = powerButton.disabled = true;
    countdownDisplay.hidden = true;
    paintActors(players);
    applyCamera(null, dt);
    return;
  }
  if (hostUid === me.uid && state.countdown > 0) {
    state.countdown = Math.max(0, state.countdown - dt);
    if (t - lastWrite >= 50 || !state.countdown) {
      lastWrite = t;
      writeState({});
    }
  }
  const countingDown = state.countdown > 0;
  const count = countingDown ? String(Math.ceil(state.countdown)) : '';
  countdownDisplay.hidden = !countingDown;
  if (countdownDisplay.textContent !== count) {
    playMatchSound(count ? 'whistle' : 'kickoff');
    countdownDisplay.textContent = count;
  }
  if (playing && !countingDown) {
    const input = { x: axis.x, y: axis.y, sprint: sprintHeld };
    if (hostUid === me.uid) matchInputs.set(me.uid, { ...input, time: t });
    else if (t - lastInputSend >= 33) {
      lastInputSend = t;
      matchTransport?.send(hostUid, { type: 'input', sequence: ++movementSequence, ...input });
    }
  }
  const tournamentDecided = roomData.tournamentId && state.clock <= 0 && state.score[0] !== state.score[1];
  if (hostUid === me.uid && tournamentDecided) void finishMatch(state.score);
  if (hostUid === me.uid && !countingDown && !tournamentDecided) {
    for (const uid of Object.keys(state.positions)) if (!players[uid] || players[uid].spectator) delete state.positions[uid];
    if (roomData.config?.fillWithBots) driveSoloPlayers(roomData, mode, matchInputs, queueAction, t);
    for (const [uid, input] of matchInputs) {
      if (!players[uid]?.bot && t - input.time > 300) matchInputs.delete(uid);
    }
    if (state.kickoffTeam) {
      state.kickoffTime = Math.max(0, (state.kickoffTime ?? 7) - dt);
      if (!state.kickoffTime) {
        state.kickoffTeam = null;
        state.coinFace = null;
      }
    } else if (!state.goalSide) {
      state.clock = Math.max(0, (state.clock ?? roomData.duration) - dt);
    }
    accumulator += dt * PHYSICS.hz;
    while (accumulator >= 1) {
      accumulator -= 1;
      const team = stepMatch(state, mode, matchInputs, liveActions, uid => {
        if (uid !== latestTouch?.uid) {
          latestTouch = { uid, assistUid: players[latestTouch?.uid]?.team === players[uid]?.team ? latestTouch.uid : null };
        }
      }, () => {
        if (t - lastPostSound < 120) return;
        lastPostSound = t;
        playMatchSound('post');
        matchTransport?.broadcast({ type: 'post-hit' }, true);
      });
      if (team) {
        state.score[team === 'blue' ? 0 : 1]++;
        const ownGoal = Boolean(latestTouch && players[latestTouch.uid]?.team !== team);
        if (state.tracksPlayerGoals && latestTouch && !ownGoal) {
          const uid = latestTouch.uid;
          state.playerGoals ??= {};
          state.playerGoals[uid] = (state.playerGoals[uid] || 0) + 1;
        }
        const goalEvent = {
          id: crypto.randomUUID(), team, scorerUid: latestTouch?.uid,
          assistUid: ownGoal ? null : latestTouch?.assistUid, ownGoal,
        };
        if (roomData.localSolo) {
          const overtime = state.overtime ? MATCH_FORMATS[roomData.config.format].overtimeSeconds : 0;
          const elapsed = Math.max(0, roomData.duration + overtime - state.clock);
          state.goals.push({ team, scorer: players[goalEvent.scorerUid]?.name, ownGoal, elapsed });
        }
        goalPause = 150;
        liveActions.clear();
        writeState({ goalEvent });
      }
      if (goalPause && --goalPause === 0) {
        state.kickoffTeam = state.goalSide > 0 ? 'red' : 'blue';
        state.kickoffTime = 7;
        state.goalSide = null;
        liveActions.clear();
        const previous = state.positions;
        state.positions = kickoff(players, mode, state.kickoffTeam);
        for (const [uid, player] of Object.entries(state.positions)) {
          player.powerCooldown = previous[uid]?.powerCooldown || 0;
        }
        state.ball = { x: 0, y: 0, vx: 0, vy: 0 };
        latestTouch = null;
      }
    }
    const clock = Math.ceil(state.clock ?? roomData.duration);
    if (roomData.config && footballMatchEnded(state, roomData.config.format, Boolean(roomData.seasonGame))) {
      updateScoreboard(state.score);
      if (roomData.localSolo) finishSoloMatch();
      else void finishMatch(state.score);
      return;
    }
    if (t - lastWrite >= 50) {
      lastWrite = t;
      writeState({});
      if (!roomData.config && clock === 0 && (!roomData.tournamentId || state.score[0] !== state.score[1])) void finishMatch(state.score);
    }
  }
  if (!fpsSince) fpsSince = t;
  frames++;
  if (t - fpsSince >= 1000) {
    document.querySelector('#matchFps').textContent = Math.round(frames * 1000 / (t - fpsSince)) + ' FPS';
    frames = 0;
    fpsSince = t;
  }
  const position = state.positions?.[me.uid];
  sprintButton.style.setProperty('--charge', (position?.stamina ?? 100) / 100);
  const recharge = position?.powerCooldown || 0;
  const connected = hostUid === me.uid || matchTransport?.ready(hostUid);
  kickButton.disabled = !playing || !connected || !canKick(state, me.uid, 'shot');
  powerButton.disabled = !playing || !connected || !canKick(state, me.uid, 'power');
  powerButton.style.setProperty('--charge', 1 - recharge / PHYSICS.powerRecharge);
  const powerTime = recharge > 0 ? Math.ceil(recharge) + 's' : '';
  if (powerButton.dataset.time !== powerTime) powerButton.dataset.time = powerTime;
  paintActors(players);
  paintKickoffAndAim(state, mine, mode);
  applyCamera(playing ? position : null, dt);
  const clockText = fmt(Math.ceil(state.clock ?? roomData.duration));
  document.querySelector('#clock').textContent = roomData.config?.format === 'firstToThree'
    ? 'Até 3 gols' : state.overtime ? `Gol de ouro · ${clockText}`
    : roomData.tournamentId && state.clock <= 0 && state.score[0] === state.score[1] ? 'Gol de ouro' : clockText;
  updateScoreboard(state.score);
}
function writeState(values) {
  const state = Object.assign(roomData.state, values);
  if (values.goalEvent) {
    playMatchSound('goal');
    showGoalCard(values.goalEvent);
  }
  if (roomData.localSolo) return;
  matchTransport?.broadcast({ type: 'snapshot', sequence: ++matchSequence, state }, Boolean(values.goalEvent));
  saveTournamentCheckpoint();
}

let checkpointAt = 0, pausedTournamentAt = 0;

function tournamentWaiting() {
  if (!roomData.tournamentId) return false;
  const game = document.querySelector('#game');
  const state = roomData.state;
  const decided = state.phase === 'finished' ||
    (!penaltyMode && state.clock <= 0 && state.score[0] !== state.score[1]);
  const connected = decided || (roomData.hostUid === me.uid
    ? hasConnectedTeams() : Boolean(matchTransport?.ready(roomData.hostUid)));
  game.classList.toggle('tournament-paused', !connected);
  if (!connected) {
    if (!game.querySelector('.tournament-reconnecting')) {
      const notice = document.createElement('p');
      notice.className = 'tournament-reconnecting';
      notice.setAttribute('role', 'status');
      notice.textContent = 'Confronto pausado. Aguardando reconexão.';
      game.append(notice);
    }
    if (!pausedTournamentAt) pausedTournamentAt = Date.now();
    return true;
  }
  if (pausedTournamentAt && roomData.hostUid === me.uid && roomData.state.until) {
    roomData.state.until += Date.now() - pausedTournamentAt;
  }
  pausedTournamentAt = 0;
  return false;
}

async function saveTournamentCheckpoint(force = false) {
  if (!roomData?.tournamentId || roomData.hostUid !== me.uid || roomData.status !== 'playing'
      || finalizingMatch === roomId || (!force && Date.now() < checkpointAt)) return;
  checkpointAt = Date.now() + 5000;
  const state = JSON.parse(JSON.stringify(roomData.state));
  state.tournamentSavedAt = pausedTournamentAt || Date.now();
  await set(ref(db, `${roomPathFor(roomId)}/state`), state)
    .catch(error => console.warn('ADMBall: não foi possível salvar o ponto de retomada', error));
}

async function finishMatch(score) {
  const id = roomId;
  const uid = me.uid;
  if (!id || roomData?.hostUid !== uid || finalizingMatch === id || Date.now() < finishRetryAfter) return;
  finalizingMatch = id;
  const attempts = penaltyMode ? roomData.state?.attempts : null;
  const state = { score: [...score], clock: 0, ...(attempts ? { attempts } : {}) };
  const finishedAt = Date.now();
  const tournamentId = roomData.tournamentId;
  const matchState = roomData.state;
  const format = MATCH_FORMATS[roomData.config?.format];
  const finishReason = matchState.overtime && score[0] !== score[1] ? 'golden_goal'
    : format?.goalTarget && Math.max(...score) >= format.goalTarget ? 'goal_target' : 'time_limit';
  try {
    if (tournamentId) {
      await callTournament('finish', { id: tournamentId, roomId: id, score: state.score, attempts });
      return;
    }
    const result = await runTransaction(ref(db, roomPathFor(id)), current => {
      if (current?.hostUid !== uid || current.status !== 'playing') return;
      if (current.config?.kingCourt) return rotateCourt(current, [...score], finishedAt);
      if (current.humanSession) {
        const session = current.humanSession;
        const lineup = activeLineup(current.players);
        current = { ...current, humanSession: {
          ...session, incomplete: session.incomplete || session.rules !== rulesSignature(current.config) ||
            !sameLineup(session.lineup, lineup) || lineup.some(player => player.bot || !isPlayerConnected(player.uid)),
        } };
      }
      const roster = Object.values(current.players || {}).filter(player => !player.spectator);
      const gameGoals = matchState.tracksPlayerGoals ? (matchState.playerGoals || {}) : null;
      const playerGoals = { ...(current.playerGoals || {}) };
      if (gameGoals) for (const player of roster) {
        const goals = gameGoals[player.uid];
        if (!player.bot && Number.isSafeInteger(goals) && goals > 0) playerGoals[player.uid] = (playerGoals[player.uid] || 0) + goals;
      }
      if (current.config?.series === 'bestOfThree') {
        const seriesResults = [...(current.seriesResults || []), [...score]];
        const wins = [0, 0];
        for (const [blue, red] of seriesResults) {
          if (blue !== red) wins[blue > red ? 0 : 1]++;
        }
        if (seriesResults.length < 3 && Math.max(...wins) < 2) {
          const players = Object.fromEntries(Object.entries(current.players).filter(([, player]) => !player.bot));
          return { ...current, status: 'waiting', players, seriesResults, ...(gameGoals ? { playerGoals } : {}),
            state: { score: [0, 0], clock: current.duration } };
        }
        state.score = wins;
        current = { ...current, seriesResults };
      }
      const resultTeams = Object.fromEntries(['blue', 'red'].map(team => [
        team, roster.filter(player => player.team === team).map(player => player.name || 'Jogador'),
      ]));
      return { ...current, status: 'finished', finishedAt, state, resultTeams,
        ...(gameGoals ? { playerGoals, tracksPlayerGoals: true } : {}),
        ...(!duelMode ? { finishReason } : {}), ...(websitePenalty ? { temporaryResult: true } : {}) };
    }, { applyLocally: false });
    if (result.committed && result.snapshot.val()?.status === 'finished') {
      if (!websitePenalty && roomDisconnect?.id === id) await cancelRoomDisconnect();
      await remove(ref(db, signalPathFor(id))).catch(console.warn);
      if (websitePenalty) {
        await remove(ref(db, roomPathFor(id)));
        if (roomDisconnect?.id === id) await cancelRoomDisconnect();
      }
    }
  } catch (error) {
    if (roomId === id && roomData?.status === 'playing') {
      finishRetryAfter = Date.now() + 2000;
      if (!tournamentId) armRoomDisconnect(id, true);
    }
    console.warn('ADMBall: não foi possível salvar o resultado', error);
  } finally {
    if (finalizingMatch === id) finalizingMatch = null;
  }
}

async function recordHumanResult(id, room) {
  const user = auth.currentUser;
  const result = humanResult(room, id);
  if (!user || !result || !Object.hasOwn(result.participants, user.uid)) return;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const token = await user.getIdToken();
      const response = await fetch('/api/admball-result', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: id }), signal: AbortSignal.timeout(8000),
      });
      if (response.status < 500) return;
    } catch { /* Retry a temporary connection failure. */ }
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
  }
}
let lastWrite=0;

function paintCoinToss(state) {
  const game = document.querySelector('#game');
  let card = game.querySelector('#coinReveal');
  const remaining = roomData.startedAt - Date.now();
  if (!state.coinFace || remaining <= 0) {
    card?.remove();
    return false;
  }
  if (!card || card.dataset.start !== String(roomData.startedAt)) {
    card?.remove();
    card = document.createElement('div');
    card.id = 'coinReveal';
    card.dataset.start = roomData.startedAt;
    card.className = 'coin-reveal';
    card.setAttribute('role', 'status');
    card.innerHTML = `<section class="coin-reveal-panel">${coinImage(state.coinFace)}<strong>${state.coinFace}</strong>
      <span>Saída do ${teamLabel(state.kickoffTeam)}</span></section>`;
    card.style.setProperty('--coin-delay', (remaining - COIN_TOSS_MS) + 'ms');
    game.append(card);
  }
  return true;
}

function otherTeam(team) { return team === 'blue' ? 'red' : 'blue'; }
function teamLabel(team) { return team === 'blue' ? 'Azul' : 'Vermelho'; }

function paintKickoffAndAim(state, mine, mode) {
  const status = document.querySelector('#kickoffStatus');
  const aim = document.querySelector('#shotGuide');
  const text = state.kickoffTeam && !state.countdown
    ? (state.coinFace ? state.coinFace + ' · ' : '') + 'Saída: ' + soloSideName(roomData, state.kickoffTeam) + ' · ' + Math.ceil(state.kickoffTime ?? 7) + 's'
    : '';
  if (status.textContent !== text) status.textContent = text;
  aim.parentElement.dataset.kickoffDefender = state.kickoffTeam ? otherTeam(state.kickoffTeam) : '';
  const player = mine && !mine.spectator ? state.positions?.[me.uid] : null;
  const preview = shotPreview && performance.now() < shotPreview.until ? shotPreview : null;
  const direction = player && !kickButton.disabled ? actionDirection(player, state.ball, axis, 'shot') : null;
  aim.hidden = !player || (!preview && !direction);
  aim.dataset.team = mine?.team || '';
  aim.classList.toggle('is-shot', Boolean(preview));
  if (aim.hidden) return;
  const { x, y } = preview || state.ball;
  const angle = preview?.angle ?? Math.atan2(direction.y, direction.x);
  const offset = PHYSICS.ballRadius + 5;
  const bounds = pitchBounds(mode);
  aim.style.left = (0.5 + (x + Math.cos(angle) * offset) / bounds.width) * 100 + '%';
  aim.style.top = (0.5 + (y + Math.sin(angle) * offset) / bounds.height) * 100 + '%';
  aim.style.setProperty('--shot-angle', angle + 'rad');
}

function finalScore(match) {
  return [0, 1].map(index => {
    const score = match.state?.score?.[index];
    return Number.isSafeInteger(score) && score >= 0 ? score : 0;
  });
}

function soloResultMarkup(match, blue, red) {
  const identity = side => {
    const club = match.soloClubs?.[side];
    const player = club || (side === 'blue' ? match.players[match.hostUid] : null);
    const name = soloSideName(match, side);
    const crest = player?.shield ? shieldMarkup(player, 'solo-result-crest')
      : `<span class="solo-result-crest solo-result-initial" aria-hidden="true">${esc(name.slice(0, 1))}</span>`;
    return `<div class="solo-result-team ${side}">${crest}<strong>${esc(name)}</strong></div>`;
  };
  const goals = side => {
    const events = (match.state.goals || []).filter(goal => goal.team === side);
    return events.map(goal => `<li class="${goal.ownGoal ? 'own-goal' : ''}">
      <span class="solo-goal-icon"><img src="/admball/ball-classic.svg" alt="${goal.ownGoal ? '' : 'Gol'}"></span>
      <span>${esc(goal.scorer || 'Autor desconhecido')}${goal.ownGoal ? '<small>Gol contra</small>' : ''}</span>
      <time>${fmt(Math.floor(goal.elapsed))}</time></li>`).join('');
  };
  const blueGoals = goals('blue'), redGoals = goals('red');
  return `<div class="solo-result-score">
    ${identity('blue')}<div class="solo-result-digits" aria-label="Azul ${blue}, Vermelho ${red}">${blue}<span>–</span>${red}</div>${identity('red')}
    </div>
    ${blueGoals || redGoals ? `<div class="solo-result-goals">
      <ul aria-label="Gols para ${esc(soloSideName(match, 'blue'))}">${blueGoals}</ul>
      <ul aria-label="Gols para ${esc(soloSideName(match, 'red'))}">${redGoals}</ul>
    </div>` : ''}`;
}

function showMatchResult(match, onReturn) {
  if (document.querySelector('#matchResult')) return;
  const [blue, red] = finalScore(match);
  const byForfeit = match.tournamentOutcome?.forfeitedBy;
  const winningSide = match.tournamentOutcome?.winner === match.hostUid ? 'blue' : 'red';
  const winner = byForfeit ? teamLabel(winningSide) + ' venceu por desistência'
    : blue === red ? 'Empate' : soloSideName(match, blue > red ? 'blue' : 'red') + ' venceu';
  const team = (side, score) => {
    const roster = match.resultTeams?.[side] ?? Object.values(match.players || {})
      .filter(player => !player.spectator && player.team === side).map(player => player.name);
    const names = Array.isArray(roster) ? roster.filter(name => typeof name === 'string').join(', ') : '';
    return `<span>${teamLabel(side)} <b>${byForfeit ? '–' : score}</b>${names ? `<small>${esc(names)}</small>` : ''}</span>`;
  };
  const dialog = document.createElement('dialog');
  dialog.id = 'matchResult';
  dialog.className = 'match-card match-result dialog';
  if (match.localSolo) dialog.classList.add('solo-result');
  dialog.setAttribute('aria-labelledby', 'matchResultTitle');
  dialog.innerHTML = `<h2 id="matchResultTitle">Fim de jogo</h2>
    ${match.localSolo ? soloResultMarkup(match, blue, red) : `<div class="match-result-score">${team('blue', blue)}${team('red', red)}</div>`}
    ${match.seriesResults?.length ? `<p>${match.seriesResults.map(([a, b], i) => `Jogo ${i + 1}: ${a} × ${b}`).join(' · ')}</p>` : ''}
    <p>${esc(winner)}</p><form method="dialog"><button class="primary">${match.seasonGame ? 'Voltar ao campeonato' : match.localSolo ? 'Voltar ao modo solo' : onReturn ? (match.tournamentId ? 'Voltar à chave' : 'Voltar ao lobby') : 'Fechar resultado'}</button></form>`;
  dialog.addEventListener('close', () => {
    dialog.remove();
    onReturn?.();
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

function returnToRoomList() {
  stopRoom?.();
  stopRoom = null;
  if (!roomData?.localSolo && (!roomData?.temporaryResult || roomData.hostUid !== me.uid)) cancelRoomDisconnect();
  closeMatchTransport();
  checkpointAt = 0;
  cancelAnimationFrame(raf);
  raf = 0;
  roomId = roomData = null;
  document.querySelector('#game').style.display = 'none';
  document.querySelector('#game').classList.remove('tournament-paused');
  root.classList.remove('in-room');
  root.style.display = 'block';
  roomHistory = false;
  roomPage = 0;
  render();
  root.querySelector(tournamentView ? '#tournamentBack' : '#available')?.focus();
}

function paintActors(players){
  const layer=document.querySelector('#actors'),orb=document.querySelector('#matchBall');if(!layer||!orb)return;const active=new Set();
  const bounds = pitchBounds(currentFootballField());
  for(const p of Object.values(players||{})){
    if(p.spectator)continue;
    active.add(p.uid);let el=actorNodes.get(p.uid);if(!el){el=document.createElement('div');actorNodes.set(p.uid,el);layer.append(el)}
    const shieldSignature=el._shieldRef===p.shield?el._shieldSignature:JSON.stringify(p.shield||null);el._shieldRef=p.shield;if(el._name!==p.name||el._team!==p.team||el._shieldSignature!==shieldSignature||el._avatarSvg!==p.avatarSvg)renderActorAppearance(el,p,shieldSignature);
    el.className=`actor ${p.team==='blue'?'blue':'red'}${p.uid===me?.uid?' self':''}${el._avatarSrc?' avatar-actor':''}`;
    const q = roomData.state.positions?.[p.uid];
    el.hidden = !q;
    if (q) {
      placeEntity(el, q, bounds, PHYSICS.playerRadius);
      updateActorEnergy(el, q);
    }
  }
  for (const [uid, node] of actorNodes) {
    if (!active.has(uid)) { node.remove(); actorNodes.delete(uid); }
  }
  placeEntity(orb, roomData.state.ball, bounds, PHYSICS.ballRadius);
}
function updateActorEnergy(actor, position) {
  let bars = actor.querySelector('.actor-energy');
  if (!bars) {
    bars = document.createElement('span');
    bars.className = 'actor-energy';
    bars.setAttribute('aria-hidden', 'true');
    bars.innerHTML = '<i></i><i></i>';
    actor.append(bars);
  }
  const stamina = Math.round(position.stamina ?? 100);
  const power = Math.round(100 * (1 - (position.powerCooldown || 0) / PHYSICS.powerRecharge));
  const value = stamina + ':' + power;
  if (bars.dataset.levels === value) return;
  bars.dataset.levels = value;
  bars.style.setProperty('--stamina', stamina + '%');
  bars.style.setProperty('--power', power + '%');
}

function placeEntity(element, position, bounds, radius) {
  element.style.left = (0.5 + position.x / bounds.width) * 100 + '%';
  element.style.top = (0.5 + position.y / bounds.height) * 100 + '%';
  element.style.width = radius * 200 / bounds.width + '%';
  element.style.height = radius * 200 / bounds.height + '%';
}
function renderActorAppearance(el,p,shieldSignature){el.replaceChildren();const avatar=avatarImageUrl(p),hasCrest=hasSelectedShield(p);el._avatarSrc=avatar;if(avatar){const img=document.createElement('img');img.className='actor-avatar-image';img.src=avatar;img.alt=`Avatar de ${p.name||'jogador'}`;el.append(img);if(hasCrest){const crest=document.createElement('span');crest.className='actor-crest';crest.innerHTML=shieldMarkup(p,'actor-crest-art');el.append(crest)}}else if(hasCrest)el.innerHTML=shieldMarkup(p,'actor-crest-art');else el.textContent=(p.name||'J').trim().slice(0,1).toUpperCase();const label=document.createElement('small');label.textContent=(p.name||'Jogador').slice(0,14);el.append(label);el._name=p.name;el._team=p.team;el._shieldSignature=shieldSignature;el._avatarSvg=p.avatarSvg}
async function deleteHostedRoom(id){
  const room=rooms[id];
  if(!room||!(room.hostUid===me.uid||me.isAdmin))return;
  const isAdminDeleting=me.isAdmin&&room.hostUid!==me.uid;
  if(!confirm(isAdminDeleting?'Apagar esta sala e desconectar todos os participantes?':'Apagar sua sala e desconectar todos os participantes?'))return;
  const button=document.querySelector(`[data-delete="${CSS.escape(id)}"]`);
  if(button){button.disabled=true;button.textContent='Apagando…'}
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
  try{
    const response = await requestRoomDeletion(id, controller.signal);
    delete rooms[id];
    showAvailable();
    authDiagnostic('room_delete_succeeded',{status:response.status});
  }catch(error){
    authDiagnostic('room_delete_failed',{errorCode:error?.name==='AbortError'?'timeout':error?.code||error?.name||'unknown'});
    if(button){button.disabled=false;button.textContent=isAdminDeleting?'Apagar sala':'Apagar minha sala'}
    alert(error?.name==='AbortError'?'O servidor não respondeu a tempo. A sala não foi removida; tente novamente.':error.message||'Não foi possível apagar a sala.');
  }finally{clearTimeout(timeout)}
}
async function requestRoomDeletion(id, signal) {
    const token=await auth.currentUser?.getIdToken();
    if(!token)throw new Error('Sua sessão expirou. Entre novamente.');
    const response=await fetch('/api/admball-delete-room',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({roomId:id}),signal:signal});
    const payload=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(payload.error||`Não foi possível apagar a sala (${response.status}).`);
    return response;
}

let leavingRoom = false;
async function leaveRoom() {
  const id = roomId;
  if (!id || leavingRoom) return;
  if (roomData?.localSolo) {
    if (roomData.status === 'playing' && confirm('Sair da partida agora?')) exitSoloMatch();
    return;
  }
  if (roomData?.status === 'finished') {
    returnToRoomList();
    return;
  }
  if (finalizingMatch === id || (roomData?.status === 'playing' && roomData.state?.phase === 'finished')) return;
  if (roomData?.tournamentId) {
    if (roomData.status === 'playing' && !confirm('Voltar à chave? Você poderá retomar este confronto.')) return;
    leavingRoom = true;
    try {
      await saveTournamentCheckpoint(true);
      if (roomId === id) returnToRoomList();
    } finally {
      leavingRoom = false;
    }
    return;
  }
  if (roomData?.status === 'playing' && !confirm('Sair da partida agora?')) return;
  leavingRoom = true;
  try {
    const isHost = roomData?.hostUid === me.uid;
    const target = ref(db, isHost ? roomPathFor(id) : `${roomPathFor(id)}/players/${me.uid}`);
    if (isHost) {
      await remove(ref(db, signalPathFor(id))).catch(console.warn);
      try {
        await remove(target);
      } catch {
        await requestRoomDeletion(id, AbortSignal.timeout(15000));
      }
      delete rooms[id];
    } else {
      await remove(target);
    }
    if (roomId === id) returnToRoomList();
  } catch (error) {
    alert('Não foi possível sair da sala: ' + error.message);
  } finally {
    leavingRoom = false;
  }
}
document.querySelector('#leave').onclick=leaveRoom;
const gameSurface = document.querySelector('#game');
const personalControls = createControlSettings(
  gameSurface.querySelector('.actions'),
  async uid => (await get(ref(db, `admball/controlPreferences/${uid}`))).val(),
  (uid, value) => set(ref(db, `admball/controlPreferences/${uid}`), value),
);

function makeControlSettingsButton(id) {
  const button = document.createElement('button');
  button.id = id;
  button.type = 'button';
  button.className = 'control-settings-trigger';
  button.setAttribute('aria-label', 'Meus controles');
  button.title = 'Meus controles';
  button.textContent = '⚙';
  button.onclick = () => {
    if (auth.currentUser?.uid === me?.uid) void personalControls.load(me.uid);
    releaseDirection();
    sprintHeld = false;
    sprintPointerId = null;
    personalControls.open(button);
  };
  return button;
}
const soloPauseButton = document.createElement('button');
soloPauseButton.id = 'soloPause';
soloPauseButton.type = 'button';
soloPauseButton.className = 'control-settings-trigger';
soloPauseButton.setAttribute('aria-label', 'Pausar partida');
soloPauseButton.title = 'Pausar partida';
soloPauseButton.innerHTML = '<i aria-hidden="true"></i>';
const soloPauseDialog = document.createElement('dialog');
soloPauseDialog.className = 'solo-field-dialog solo-pause-dialog';
soloPauseDialog.setAttribute('aria-labelledby', 'soloPauseTitle');
soloPauseDialog.innerHTML = '<form method="dialog"><h2 id="soloPauseTitle">Partida pausada</h2><button class="primary" autofocus>Continuar partida</button></form>';
if (!duelMode) {
  const tools = document.createElement('div');
  tools.className = 'match-topbar-tools';
  tools.append(soloPauseButton, makeControlSettingsButton('matchControlSettings'));
  gameSurface.querySelector('.game-topbar').append(tools);
  document.body.append(soloPauseDialog);
}
soloPauseButton.onclick = () => {
  if (!roomData?.localSolo || roomData.status !== 'playing' || soloPauseDialog.open) return;
  roomData.pausedAt = performance.now();
  releaseDirection();
  sprintHeld = false;
  sprintPointerId = null;
  liveActions.clear();
  setMatchAudio(false);
  soloPauseDialog.showModal();
};
soloPauseDialog.onclose = () => {
  if (roomData?.pausedAt == null) return;
  roomData.pausedDuration = (roomData.pausedDuration ?? 0) + performance.now() - roomData.pausedAt;
  delete roomData.pausedAt;
  last = 0;
  setMatchAudio(true);
  soloPauseButton.focus();
};
const pad = document.querySelector('#pad');
const knob = document.querySelector('#knob');
let directionTouch = null;

gameSurface.addEventListener('pointerdown', event => {
  const player = roomData?.players?.[me?.uid];
  if (duelMode || event.button !== 0 || directionTouch || roomData?.status !== 'playing'
      || !player || player.spectator || event.target.closest('header, button, select, label, #matchChat, [role="dialog"]')) return;

  const radius = pad.offsetWidth / 2;
  directionTouch = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    travel: Math.max(12, radius * .64),
  };
  pad.classList.add('is-active');
  gameSurface.setPointerCapture(event.pointerId);
});

gameSurface.addEventListener('pointermove', event => {
  if (event.pointerId !== directionTouch?.pointerId) return;
  const x = event.clientX - directionTouch.x;
  const y = event.clientY - directionTouch.y;
  const distance = Math.hypot(x, y);
  const travel = directionTouch.travel;
  const strength = Math.min(1, Math.max(0, (distance - 3) / (travel - 3)));
  axis = distance ? { x: x / distance * strength, y: y / distance * strength } : { x: 0, y: 0 };
  knob.style.transform = `translate(${axis.x * travel}px, ${axis.y * travel}px)`;
});

function releaseDirection(event) {
  if (!directionTouch || (event && event.pointerId !== directionTouch.pointerId)) return;
  const { pointerId } = directionTouch;
  directionTouch = null;
  axis = { x: 0, y: 0 };
  knob.style.transform = '';
  pad.classList.remove('is-active');
  if (gameSurface.hasPointerCapture(pointerId)) gameSurface.releasePointerCapture(pointerId);
}

for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  gameSurface.addEventListener(event, releaseDirection);
}
window.addEventListener('resize', () => releaseDirection());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) releaseDirection();
});
const sprintButton = document.querySelector('#sprint');
const powerButton = document.querySelector('#power');
const kickButton = document.querySelector('#kick');
const countdownDisplay = document.querySelector('#matchCountdown');
let shotPreview = null;
let sprintPointerId = null;
sprintButton.onpointerdown = event => {
  if (event.button !== 0 || sprintPointerId !== null) return;
  sprintButton.setPointerCapture(event.pointerId);
  sprintPointerId = event.pointerId;
  sprintHeld = true;
};
function releaseSprint(event) {
  if (event.pointerId !== sprintPointerId) return;
  sprintPointerId = null;
  sprintHeld = false;
}
sprintButton.onpointerup = sprintButton.onpointercancel = sprintButton.onlostpointercapture = releaseSprint;
sprintButton.onkeydown = event => {
  if (event.code === 'Space' || event.code === 'Enter') { event.preventDefault(); sprintHeld = true; }
};
sprintButton.onkeyup = sprintButton.onblur = () => { sprintHeld = false; };
window.addEventListener('blur', () => { sprintHeld = false; releaseDirection(); });

for (const [id, kind] of [['kick', 'shot'], ['power', 'power']]) {
  const button = document.getElementById(id);
  const act = () => {
    if (button.disabled || roomData?.status !== 'playing' || Date.now() < roomData.startedAt
        || !canKick(roomData.state, me.uid, kind)) return;
    const { ball, positions } = roomData.state;
    const direction = actionDirection(positions[me.uid], ball, axis, kind);
    if (direction) {
      shotPreview = { x: ball.x, y: ball.y, angle: Math.atan2(direction.y, direction.x), until: performance.now() + 320 };
    }
    if (roomData.hostUid === me.uid) queueAction(me.uid, kind);
    else matchTransport?.send(roomData.hostUid, { type: 'action', kind }, true);
  };
  button.onpointerdown = event => { if (event.button === 0) act(); };
  button.onclick = event => { if (event.detail === 0) act(); };
}

const reactions = ['👏', '🔥', '😮', '😂', '🙌', '⚽', '🤝', '🧤'];
const reactionTimes = new Map();
let lastReactionSent = -Infinity;
let lastChatSent = -Infinity;
function matchCommsMuted(kind) {
  try { return localStorage.getItem(`admball.comms.${me?.uid}.${kind}`) === 'muted'; }
  catch { return false; }
}

function muteControl(kind, copy, onMute) {
  const label = document.createElement('label');
  label.className = 'match-comms-setting';
  const toggle = document.createElement('input');
  toggle.type = 'checkbox';
  label.append(toggle, copy);
  toggle.onchange = () => {
    try { localStorage.setItem(`admball.comms.${me?.uid}.${kind}`, toggle.checked ? 'muted' : 'on'); } catch {}
    if (toggle.checked) onMute();
  };
  return { label, toggle };
}
const reactionToggle = document.querySelector('#reactionToggle');
const reactionMenu = document.querySelector('#reactionMenu');
reactionToggle.onclick = () => {
  reactionMenu.hidden = !reactionMenu.hidden;
  if (!reactionMenu.hidden) chatPanel.open = false;
  reactionToggle.setAttribute('aria-expanded', String(!reactionMenu.hidden));
  reactionMute.toggle.checked = matchCommsMuted('reaction');
};
const reactionHeading = document.createElement('strong');
reactionHeading.className = 'match-reaction-heading';
reactionHeading.textContent = 'Reações';
reactionMenu.append(reactionHeading);
for (const emoji of reactions) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = emoji;
  button.setAttribute('aria-label', ({'👏':'Aplausos','🔥':'Fogo','😮':'Surpresa','😂':'Risada','🙌':'Comemoração','⚽':'Futebol','🤝':'Cumprimento','🧤':'Defesa'})[emoji]);
  button.onclick = () => {
    reactionMenu.hidden = true;
    reactionToggle.setAttribute('aria-expanded', 'false');
    const now = performance.now();
    if (roomData?.status !== 'playing' || now - lastReactionSent < 2500) return;
    lastReactionSent = now;
    if (roomData.hostUid === me.uid) sendReaction(me.uid, emoji);
    else matchTransport?.send(roomData.hostUid, { type: 'reaction', emoji }, true);
  };
  reactionMenu.append(button);
}
const reactionMute = muteControl('reaction', 'Silenciar reações recebidas', () => {
  document.querySelectorAll('.actor-reaction').forEach(node => node.remove());
});
reactionMenu.append(reactionMute.label);

function sendReaction(uid, emoji) {
  if (!reactions.includes(emoji) || !roomData.players?.[uid]) return;
  const now = performance.now();
  if (now - (reactionTimes.get(uid) ?? -Infinity) < 2500) return;
  reactionTimes.set(uid, now);
  showReaction(uid, emoji);
  matchTransport?.broadcast({ type: 'reaction', uid, emoji }, true);
}

function showReaction(uid, emoji) {
  if (!reactions.includes(emoji) || !roomData.players?.[uid] || (uid !== me.uid && matchCommsMuted('reaction'))) return;
  const actor = actorNodes.get(uid);
  if (!actor || actor.hidden) return;
  actor.querySelector('.actor-reaction')?.remove();
  const node = document.createElement('span');
  node.className = 'actor-reaction';
  node.textContent = emoji;
  actor.append(node);
  setTimeout(() => node.remove(), 2400);
}

let penaltyStage = null, selectedPenalty = null;
const penaltyChoices = new Map();
let duelSyncAt = 0;

function syncDuelState(state) {
  const now = performance.now();
  if (now - duelSyncAt < 1000) return;
  duelSyncAt = now;
  matchTransport?.broadcast({ type: 'snapshot', sequence: ++matchSequence, state }, true);
  saveTournamentCheckpoint();
}

function acceptPenaltyPick(team, round, choice) {
  const state = roomData?.state;
  if (!['blue', 'red'].includes(team) || state?.phase !== 'pick' || state.round !== round
    || Date.now() >= state.until || !choice || ![choice.x, choice.y, choice.power].every(Number.isFinite)
    || Math.abs(choice.x) > 1 || Math.abs(choice.y) > 1 || choice.power < .16 || choice.power > 1 || penaltyChoices.has(team)) return false;
  const spin = choice.spin ?? 0;
  if (!Number.isFinite(spin) || Math.abs(spin) > 1) return false;
  penaltyChoices.set(team, { x: choice.x, y: choice.y, power: choice.power, spin });
  return true;
}

function showPenaltyGame() {
  const game = document.querySelector('#game');
  game.style.display = 'block';
  game.classList.add('is-penalty', 'is-shootout');
  game.classList.toggle('has-website-penalty', websitePenalty);
  root.style.display = 'none';
  if (!penaltyStage) penaltyStage = makeShootoutView(game, choice => {
    const player = roomData?.players?.[me.uid], state = roomData?.state;
    if (!player || player.spectator || state?.phase !== 'pick' || selectedPenalty?.round === state.round) return;
    const sent = roomData.hostUid === me.uid ? acceptPenaltyPick(player.team, state.round, choice)
      : matchTransport?.send(roomData.hostUid, { type: 'penalty-pick', choice, round: state.round }, true);
    if (sent) selectedPenalty = { round: state.round };
  }, { website: websitePenalty });
  updateScoreIdentities();
  if (!raf) {
    setMatchAudio(true);
    raf = requestAnimationFrame(penaltyFrame);
  }
}

function penaltyFrame() {
  raf = requestAnimationFrame(penaltyFrame);
  if (!penaltyStage || roomData?.status !== 'playing' || leavingRoom || tournamentWaiting()) return;
  const {state, hostUid, players} = roomData;
  if (hostUid === me.uid && resolveShootout(state, penaltyChoices, Date.now(), websitePenalty)) writeState({});
  if (hostUid === me.uid) syncDuelState(state);
  if (hostUid === me.uid && state.phase === 'finished') void finishMatch(state.score);
  const clock = document.querySelector('#clock');
  const next = state.phase === 'pick' ? Math.max(0, Math.ceil((state.until - Date.now()) / 1000)) + 's' : '—';
  if (clock.textContent !== next) clock.textContent = next;
  const player = players?.[me.uid];
  paintShootout(penaltyStage, state, player && !player.spectator ? player.team : null,
    selectedPenalty?.round === state.round, Object.values(players || {}).filter(p => !p.spectator), avatarImageUrl);
  if (websitePenalty && state.phase === 'replay' && penaltyStage.dataset.revealed !== String(state.round)) return;
  updateScoreboard(state.score);
  paintAttempts(state);
}

let pendingTic = null;
function acceptTicPick(team, index, move) {
  const state = roomData.state;
  if (move !== state.board.filter(Boolean).length || !playCell(state, team, index)) return false;
  matchTransport?.broadcast({type: 'snapshot', sequence: ++matchSequence, state}, true);
  return true;
}

function showTicGame() {
  const game = document.querySelector('#game');
  game.style.display = 'block';
  game.classList.add('is-penalty','is-tic');
  root.style.display = 'none';
  if (!penaltyStage) {
    pendingTic = null;
    penaltyStage = makeTicTacToeView(game, index => {
      const {state, hostUid, players} = roomData;
      const player = players?.[me.uid];
      if (!player || player.spectator || player.team !== state.turn) return;
      const move = state.board.filter(Boolean).length;
      if (hostUid === me.uid) acceptTicPick(player.team, index, move);
      else if (matchTransport?.send(hostUid, {type:'tic-pick', index, move}, true)) {
        pendingTic = { move, until: performance.now() + 1500 };
      }
    });
  }
  updateScoreIdentities();
  document.querySelector('#clock').textContent = '1×1';
  if (!raf) raf = requestAnimationFrame(ticFrame);
}

function ticFrame(time) {
  raf = requestAnimationFrame(ticFrame);
  if (!penaltyStage || roomData?.status !== 'playing') return;
  const {state, hostUid, players} = roomData;
  if (hostUid === me.uid) syncDuelState(state);
  if (hostUid === me.uid && state.phase === 'finished') void finishMatch(state.score);
  const team = players?.[me.uid]?.spectator ? null : players?.[me.uid]?.team;
  const key = JSON.stringify(state.board) + ':' + state.phase + ':' + team;
  const pending = pendingTic?.move === state.board.filter(Boolean).length && time < pendingTic.until;
  const renderKey = key + ':' + Boolean(pending);
  if (penaltyStage.dataset.render === renderKey) return;
  penaltyStage.dataset.render = renderKey;
  updateScoreboard(state.score);
  paintTicTacToe(penaltyStage,state,team,pending);
}

const chatPanel = document.querySelector('#matchChat');
const chatForm = document.querySelector('#chatForm');
const chatText = document.querySelector('#chatText');
const chatMessages = document.querySelector('#chatMessages');
const spectatorChat = document.querySelector('#spectatorChat');
const chatStatus = document.querySelector('#chatStatus');
const chatTimes = new Map();
const pingMetric = document.querySelector('#matchPing');
let pingSentAt = null, pingCheckedAt = -Infinity;

if (penaltyMode) {
  const picker = document.querySelector('#penaltyBallModel');
  try { picker.value = localStorage.getItem('admball.ballModel') || 'classic'; } catch {}
  picker.value ||= 'classic';
  const setPenaltyBall = () => { gameSurface.dataset.ballModel = picker.value; };
  setPenaltyBall();
  picker.onchange = () => {
    setPenaltyBall();
    try { localStorage.setItem('admball.ballModel', picker.value); } catch {}
  };
}

function resetChat() {
  chatTimes.clear();
  chatMessages.replaceChildren();
  spectatorChat.replaceChildren();
  document.querySelectorAll('.actor-chat').forEach(node => node.remove());
  chatForm.reset();
  chatStatus.textContent = '';
  chatPanel.open = false;
  chatPanel.classList.remove('has-unread');
  pingSentAt = null;
  pingCheckedAt = -Infinity;
  pingMetric.textContent = 'Ping —';
  shotPreview = null;
}

function updatePing(now, hostUid) {
  if (roomData.localSolo) return;
  if (hostUid === me.uid) {
    pingMetric.textContent = 'Ping 0 ms';
    return;
  }
  if (!matchTransport?.ready(hostUid)) {
    pingMetric.textContent = 'Ping —';
    return;
  }
  if (now - pingCheckedAt < 2000) return;
  if (pingSentAt !== null) pingMetric.textContent = 'Ping —';
  pingCheckedAt = now;
  pingSentAt = performance.now();
  matchTransport.send(hostUid, { type: 'ping', sentAt: pingSentAt });
}

function chatMessage(text) {
  return typeof text === 'string' ? text.trim().slice(0, 140) : '';
}

function showChat(uid, text) {
  const player = roomData.players?.[uid];
  const message = chatMessage(text);
  if (!player || !message || (uid !== me.uid && matchCommsMuted('chat'))) return;
  const row = document.createElement('li');
  row.classList.toggle('chat-own-message', uid === me.uid);
  if (!player.spectator && ['blue', 'red'].includes(player.team)) row.dataset.team = player.team;
  const author = document.createElement('div');
  author.className = 'chat-author';
  const name = document.createElement('strong');
  name.textContent = player.name || 'Jogador';
  author.append(name);
  if (player.spectator) {
    const role = document.createElement('span');
    role.textContent = 'Espectador';
    author.append(role);
  }
  row.append(author, message);
  chatMessages.append(row);
  if (chatMessages.childElementCount > 30) chatMessages.firstElementChild.remove();
  chatMessages.scrollTop = chatMessages.scrollHeight;
  if (!chatPanel.open && uid !== me.uid) chatPanel.classList.add('has-unread');

  const actor = actorNodes.get(uid);
  const bubble = document.createElement('span');
  bubble.setAttribute('aria-hidden', 'true');
  if (player.spectator) {
    bubble.append(name.cloneNode(true), ' ' + message);
    spectatorChat.replaceChildren(bubble);
  } else if (actor && !actor.hidden) {
    actor.querySelector('.actor-chat')?.remove();
    bubble.className = 'actor-chat';
    bubble.textContent = message;
    actor.append(bubble);
  } else {
    return;
  }
  setTimeout(() => bubble.remove(), Math.min(7000, 3100 + message.length * 28));
}

function relayChat(uid, text) {
  const message = chatMessage(text);
  const now = performance.now();
  if (!message || !roomData.players?.[uid] || now - (chatTimes.get(uid) ?? -Infinity) < 1500) return;
  chatTimes.set(uid, now);
  showChat(uid, message);
  matchTransport?.broadcast({ type: 'chat', uid, text: message }, true);
}

function sendChat(text) {
  if (duelMode || roomData?.status !== 'playing' || !chatMessage(text)) return false;
  const now = performance.now();
  if (now - lastChatSent < 1500) {
    chatStatus.textContent = 'Aguarde um instante para enviar outra mensagem.';
    return false;
  }
  if (roomData.hostUid === me.uid) relayChat(me.uid, text);
  else if (!matchTransport?.send(roomData.hostUid, { type: 'chat', text }, true)) {
    chatStatus.textContent = 'Aguardando conexão com o anfitrião.';
    return false;
  }
  lastChatSent = now;
  chatStatus.textContent = '';
  return true;
}

chatForm.onsubmit = event => {
  event.preventDefault();
  if (sendChat(chatText.value)) chatText.value = '';
};
chatPanel.addEventListener('toggle', () => {
  if (chatPanel.open) {
    reactionMenu.hidden = true;
    reactionToggle.setAttribute('aria-expanded', 'false');
    chatMute.toggle.checked = matchCommsMuted('chat');
    chatPanel.classList.remove('has-unread');
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }
});
const closeMatchChat = () => {
  chatPanel.open = false;
  chatPanel.querySelector('summary').focus();
};
document.querySelector('#chatClose').onclick = closeMatchChat;
for (const panel of [chatPanel, reactionMenu]) {
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (panel === chatPanel) closeMatchChat();
    else {
      reactionMenu.hidden = true;
      reactionToggle.setAttribute('aria-expanded', 'false');
      reactionToggle.focus();
    }
  });
}
for (const text of ['Boa!', 'Toca!', 'Minha!', 'Volta!', 'Que defesa!', 'Foi mal!', 'Boa partida!']) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  button.onclick = () => sendChat(text);
  document.querySelector('#quickChat').append(button);
}
const chatMute = muteControl('chat', 'Silenciar mensagens recebidas', () => {
  chatMessages.replaceChildren();
  spectatorChat.replaceChildren();
  document.querySelectorAll('.actor-chat').forEach(node => node.remove());
});
document.querySelector('#quickChat').after(chatMute.label);
