export default function Flama({ id }) {
  return (
    <svg className={`jg-login__llama jg-login__llama--${id}`} viewBox="0 0 200 260" aria-hidden="true">
      <defs>
        <linearGradient id={`jg-flama-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FF9500" />
          <stop offset="1" stopColor="#C2410C" />
        </linearGradient>
      </defs>
      <path
        d="M100 255c-38-33-66-65-66-115 0-46 32-74 62-58 16 9 24 30 18 52-4 15-18 25-34 22 22 18 46 4 52-18 12 40-4 74-32 117z"
        fill={`url(#jg-flama-${id})`}
      />
    </svg>
  );
}
