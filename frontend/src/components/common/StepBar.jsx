const DEFAULT_STEPS = ['Nhập thông tin', 'Xác nhận thông tin', 'Hoàn tất'];

export default function StepBar({ steps = DEFAULT_STEPS, currentStep = 1, activeStep }) {
  const current = activeStep ?? currentStep;
  return <nav className="step-bar" aria-label="Tiến trình">
    {steps.map((label, index) => {
      const step = index + 1;
      const state = step < current ? 'complete' : step === current ? 'active' : 'upcoming';
      return <div className={`step-bar__item step-bar__item--${state}`} key={`${label}-${step}`}>
        <span className="step-bar__number" aria-current={state === 'active' ? 'step' : undefined}>{step}</span>
        <span className="step-bar__label">{label}</span>
      </div>;
    })}
  </nav>;
}
