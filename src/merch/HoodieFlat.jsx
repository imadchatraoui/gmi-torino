// La felpa vista da dietro, disegnata: prende il colore scelto e porta la stampa vera (dall'SVG originale).
// Sostituisce la felpa 3D finché il modello non c'è (vedi MODELLO_3D in MerchPage.jsx).
const SAGOMA =
  'M200 18C232 18 258 34 268 62L272 78C300 84 326 92 344 104C362 116 370 134 374 156L392 300C394 318 392 330 386 338L352 344C346 336 344 326 342 316L320 200L322 392C322 404 316 412 306 414L94 414C84 412 78 404 78 392L80 200L58 316C56 326 54 336 48 344L14 338C8 330 6 318 8 300L26 156C30 134 38 116 56 104C74 92 100 84 128 78L132 62C142 34 168 18 200 18Z'

export default function HoodieFlat({ color }) {
  return (
    <svg className="mc-flat" viewBox="0 0 400 432" role="img" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="mc-flat-clip">
          <path d={SAGOMA} />
        </clipPath>
        {/* luce dall'alto e ombre ai lati: volume senza effetti finti */}
        <linearGradient id="mc-flat-light" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.1" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.22" />
        </linearGradient>
        <linearGradient id="mc-flat-side" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0.28" />
          <stop offset="0.22" stopColor="#000" stopOpacity="0" />
          <stop offset="0.78" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.28" />
        </linearGradient>
      </defs>
      <ellipse cx="200" cy="420" rx="150" ry="9" fill="#000" opacity="0.12" />
      <path className="mc-flat__body" d={SAGOMA} fill={color} stroke="var(--hood-edge)" strokeWidth="1.5" />
      <g clipPath="url(#mc-flat-clip)">
        <rect width="400" height="432" fill="url(#mc-flat-light)" />
        <rect width="400" height="432" fill="url(#mc-flat-side)" />
        {/* cuciture: cappuccio, spalle, polsini, fondo a coste */}
        <g fill="none" stroke="#fff" strokeOpacity="0.09" strokeWidth="1.4">
          <path d="M200 20V86" />
          <path d="M128 80C150 92 250 92 272 80" />
          <path d="M80 200C78 160 70 124 56 104M320 200C322 160 330 124 344 104" />
          <path d="M18 322L52 328M348 328L382 322" />
          <path d="M79 384H321" />
        </g>
        <g stroke="#000" strokeOpacity="0.12" strokeWidth="1">
          {Array.from({ length: 34 }, (_, i) => (
            <path key={i} d={`M${86 + i * 7} 388V412`} />
          ))}
        </g>
      </g>
      <image href="/merch/stampa.webp" x="119" y="128" width="162" height="190" preserveAspectRatio="xMidYMid meet" />
    </svg>
  )
}
