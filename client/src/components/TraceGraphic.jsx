export default function TraceGraphic() {
  return (
    <svg className="trace-art" viewBox="0 0 360 200" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="plate" x2="0.9" y2="1">
          <stop stopColor="#22695d" /><stop offset="1" stopColor="#0c2529" />
        </linearGradient>
        <linearGradient id="cloth" x2="1" y2="0.5">
          <stop stopColor="#cbffec" /><stop offset=".55" stopColor="#60ffbf" /><stop offset="1" stopColor="#19ac90" />
        </linearGradient>
        <path id="tile" d="M105 106 Q96 101 105 96 L172 62 Q180 58 188 62 L255 96 Q264 101 255 106 L188 141 Q180 145 172 141Z" />
      </defs>
      <g stroke="#3a8f7d" strokeDasharray="4 5">
        <path d="M26 69H62L130 104M334 69H298L230 104M26 154H62L130 119M334 154H298L230 119" />
      </g>
      {[[26,69],[334,69],[26,154],[334,154]].map(([x,y]) =>
        <circle key={x + "-" + y} cx={x} cy={y} r="4" stroke="#60e4b8" fill="#163d38" />)}
      {[36,18,0].map((offset) => (
        <g key={offset} transform={"translate(0 " + offset + ")"}>
          <use href="#tile" y="5" fill="#0d2326" stroke="#338673" />
          <use href="#tile" fill="url(#plate)" stroke={offset ? "#409886" : "#73fcd2"} />
          <use href="#tile" transform="translate(27 15) scale(.85)" stroke="#59c3a3" strokeDasharray="3 5" opacity=".6" />
        </g>
      ))}
      <ellipse cx="166" cy="103" rx="13" ry="6" stroke="#62edbd" />
      <path d="M166 103V27" stroke="#b0ffe0" strokeWidth="4" strokeLinecap="round" />
      <path d="M168 31C190 12 199 45 225 24L225 62C198 83 191 50 168 69Z" fill="url(#cloth)" />
    </svg>
  );
}
