export interface RawSampleDesign {
  id: string;
  title: string;
  fileName: string;
  svgContent: string;
}

export const SAMPLE_DESIGNS: RawSampleDesign[] = [
  {
    id: 'sample-merapi-crest',
    title: 'Emblem Gunung Nusantara',
    fileName: 'emblem-gunung-nusantara.svg',
    svgContent: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <path d="M200 24 L350 110 L350 290 L200 376 L50 290 L50 110 Z" fill="#1E3A5F"/>
  <path d="M200 42 L334 119 L334 281 L200 358 L66 281 L66 119 Z" fill="#F5F1E6"/>
  <circle cx="200" cy="145" r="56" fill="#C83E2B"/>
  <path d="M66 245 L146 142 L202 208 L244 162 L334 245 L334 281 L200 358 L66 281 Z" fill="#166534"/>
  <path d="M146 142 L175 178 L156 174 L144 188 L134 174 L118 180 Z" fill="#FFFFFF"/>
  <path d="M244 162 L268 188 L252 184 L242 196 L232 182 L222 186 Z" fill="#FFFFFF"/>
  <path d="M66 254 L334 254 L334 281 L200 358 L66 281 Z" fill="#1E3A5F"/>
  <path d="M110 278 Q155 262 200 278 T290 278" fill="none" stroke="#EAB308" stroke-width="10" stroke-linecap="round"/>
  <path d="M135 304 Q168 292 200 304 T265 304" fill="none" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round"/>
  <circle cx="200" cy="332" r="9" fill="#EAB308"/>
  <polygon points="105,112 110,124 123,124 113,132 117,144 105,137 93,144 97,132 87,124 100,124" fill="#EAB308"/>
  <polygon points="295,112 300,124 313,124 303,132 307,144 295,137 283,144 287,132 277,124 290,124" fill="#EAB308"/>
</svg>`,
  },
  {
    id: 'sample-kopi-lokal',
    title: 'Kopi Senja Vintage',
    fileName: 'kopi-senja-vintage.svg',
    svgContent: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 340">
  <rect x="20" y="20" width="380" height="300" rx="28" fill="#4A2C1B"/>
  <rect x="34" y="34" width="352" height="272" rx="20" fill="#E9DFC9"/>
  <circle cx="210" cy="170" r="106" fill="#C2410C"/>
  <circle cx="210" cy="170" r="88" fill="#1C1C1E"/>
  <path d="M150 156 L270 156 L256 226 Q252 240 236 240 L184 240 Q168 240 164 226 Z" fill="#FFFFFF"/>
  <path d="M266 168 L286 168 Q304 168 304 188 Q304 210 282 210 L260 210" fill="none" stroke="#FFFFFF" stroke-width="14" stroke-linecap="round"/>
  <rect x="140" y="246" width="140" height="14" rx="7" fill="#EAB308"/>
  <path d="M180 140 Q170 120 184 102 Q196 86 184 72" fill="none" stroke="#F59E0B" stroke-width="10" stroke-linecap="round"/>
  <path d="M210 138 Q200 116 214 98 Q226 82 214 68" fill="none" stroke="#F59E0B" stroke-width="10" stroke-linecap="round"/>
  <path d="M240 140 Q230 120 244 102 Q256 86 244 72" fill="none" stroke="#F59E0B" stroke-width="10" stroke-linecap="round"/>
  <rect x="64" y="64" width="24" height="24" rx="6" fill="#4B2E1D"/>
  <rect x="332" y="64" width="24" height="24" rx="6" fill="#4B2E1D"/>
  <rect x="64" y="252" width="24" height="24" rx="6" fill="#4B2E1D"/>
  <rect x="332" y="252" width="24" height="24" rx="6" fill="#4B2E1D"/>
</svg>`,
  },
  {
    id: 'sample-botanical-tiger',
    title: 'Kepala Harimau Grafis',
    fileName: 'kepala-harimau-grafis.svg',
    svgContent: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 380">
  <polygon points="84,126 112,48 164,96" fill="#EA580C"/>
  <polygon points="316,126 288,48 236,96" fill="#EA580C"/>
  <polygon points="104,116 119,70 150,100" fill="#1C1C1E"/>
  <polygon points="296,116 281,70 250,100" fill="#1C1C1E"/>
  <path d="M90 120 L200 76 L310 120 L334 218 L272 308 L200 344 L128 308 L66 218 Z" fill="#F97316"/>
  <path d="M126 244 L200 226 L274 244 L260 306 L200 338 L140 306 Z" fill="#FFFFFF"/>
  <path d="M168 88 L200 132 L232 88 L218 118 L200 162 L182 118 Z" fill="#1C1C1E"/>
  <polygon points="94,158 148,166 132,184 82,182" fill="#1C1C1E"/>
  <polygon points="306,158 252,166 268,184 318,182" fill="#1C1C1E"/>
  <polygon points="74,208 134,204 114,228 70,230" fill="#1C1C1E"/>
  <polygon points="326,208 266,204 286,228 330,230" fill="#1C1C1E"/>
  <polygon points="122,190 166,184 156,214 128,210" fill="#FACC15"/>
  <polygon points="278,190 234,184 244,214 272,210" fill="#FACC15"/>
  <circle cx="148" cy="198" r="8" fill="#1C1C1E"/>
  <circle cx="252" cy="198" r="8" fill="#1C1C1E"/>
  <polygon points="178,242 222,242 200,272" fill="#DC2626"/>
  <path d="M162 288 L200 272 L238 288 L224 304 L200 294 L176 304 Z" fill="#1C1C1E"/>
  <polygon points="168,288 178,312 186,292" fill="#FFFFFF"/>
  <polygon points="232,288 222,312 214,292" fill="#FFFFFF"/>
  <path d="M150 226 L180 232 L180 240 L146 238 Z" fill="#0EA5E9"/>
  <path d="M250 226 L220 232 L220 240 L254 238 Z" fill="#0EA5E9"/>
</svg>`,
  },
  {
    id: 'sample-skate-bolt',
    title: 'Kilat Retro 7 Warna',
    fileName: 'kilat-retro-7-warna.svg',
    svgContent: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 420">
  <circle cx="190" cy="210" r="168" fill="#0F172A"/>
  <circle cx="190" cy="210" r="146" fill="#0EA5E9"/>
  <circle cx="190" cy="210" r="124" fill="#14B8A6"/>
  <circle cx="190" cy="210" r="100" fill="#FACC15"/>
  <circle cx="190" cy="210" r="76" fill="#EA580C"/>
  <polygon points="212,48 112,226 178,226 154,372 268,186 202,186" fill="#DC2626"/>
  <polygon points="204,76 132,212 186,212 170,326 248,196 194,196" fill="#FFFFFF"/>
  <circle cx="96" cy="96" r="12" fill="#FFFFFF"/>
  <circle cx="284" cy="324" r="12" fill="#FFFFFF"/>
</svg>`,
  },
];
