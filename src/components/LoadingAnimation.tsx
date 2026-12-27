interface LoadingAnimationProps {
  small?: boolean;
}

export function LoadingAnimation({ small = false }: LoadingAnimationProps) {
  return (
    <span
      className={`banter-loader${small ? ' banter-loader--small' : ''}`}
      aria-hidden="true"
    >
      {Array.from({ length: 9 }, (_, index) => (
        <span className="banter-loader__box" key={index} />
      ))}
    </span>
  );
}
