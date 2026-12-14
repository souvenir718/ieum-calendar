// 12월 한정: 결정 모양 눈송이 몇 개를 달력 앞쪽에서 천천히 내린다 (작은 점 눈은 globals.css의 body::before/::after가 달력 뒤에서 담당)
// 값은 고정 배열 — SSR/CSR 결과가 같아야 hydration 불일치가 없다
const FLAKES = [
  { left: 6, size: 14, duration: 19, delay: -3, drift: 22, opacity: 0.7, spin: 140 },
  { left: 19, size: 12, duration: 23, delay: -14, drift: -18, opacity: 0.55, spin: -120 },
  { left: 33, size: 15, duration: 21, delay: -8, drift: 16, opacity: 0.65, spin: 160 },
  { left: 48, size: 13, duration: 25, delay: -19, drift: -24, opacity: 0.6, spin: -150 },
  { left: 61, size: 14, duration: 20, delay: -1, drift: 20, opacity: 0.7, spin: 130 },
  { left: 74, size: 12, duration: 24, delay: -11, drift: -14, opacity: 0.55, spin: -110 },
  { left: 86, size: 15, duration: 22, delay: -17, drift: 18, opacity: 0.65, spin: 150 },
  { left: 95, size: 13, duration: 26, delay: -6, drift: -20, opacity: 0.6, spin: -140 },
];

export default function ChristmasSnowfall() {
  return (
    <div className="xmas-snowfall" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <svg
          key={i}
          className="xmas-snowflake"
          viewBox="0 0 16 16"
          width={f.size}
          height={f.size}
          style={{
            left: `${f.left}%`,
            animationDuration: `${f.duration}s`,
            animationDelay: `${f.delay}s`,
            "--snow-drift": `${f.drift}px`,
            "--snow-opacity": f.opacity,
            "--snow-spin": `${f.spin}deg`,
          }}
        >
          <path d="M8 1.2V14.8M2.1 4.6L13.9 11.4M13.9 4.6L2.1 11.4M6.4 2.7L8 4.1L9.6 2.7M6.4 13.3L8 11.9L9.6 13.3M2.6 6.7L4.5 6L3.9 4.1M13.4 9.3L11.5 10L12.1 11.9M12.1 4.1L11.5 6L13.4 6.7M3.9 11.9L4.5 10L2.6 9.3" />
        </svg>
      ))}
    </div>
  );
}
