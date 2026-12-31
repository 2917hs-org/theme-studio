import { friendlyLabelFor } from '../data/scopeLabels';
import { useAssignments } from '../store/useAssignments';
import { defaultBackgroundFor } from '../theme/baseline';
import { CONTRAST_LIMIT, READABLE_CONTRAST, measureContrast } from '../theme/contrast';
import { MAX_WEIGHT, MIN_WEIGHT, REGULAR_WEIGHT, fontWeightName } from '../theme/fontWeight';
import { RotateCcwIcon } from './icons';

// Rounded down, so a color just under the minimum never reads as "4.5:1".
const formatRatio = (ratio: number) => `${(Math.floor(ratio * 10) / 10).toFixed(1)}:1`;

const contrastName = (amount: number) =>
  amount === 0 ? 'Original' : `${Math.abs(amount)}% ${amount < 0 ? 'softer' : 'sharper'}`;

interface AdjustRowProps {
  label: string;
  value: number;
  /** Where Reset goes back to. */
  original: number;
  min: number;
  max: number;
  step: number;
  valueName: string;
  disabled?: boolean;
  title?: string;
  onChange: (value: number) => void;
}

function AdjustRow({ label, value, original, min, max, step, valueName, disabled, title, onChange }: AdjustRowProps) {
  return (
    <>
      <span className="field-label-title">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        title={title}
        aria-label={label}
        aria-valuetext={valueName}
      />
      <span className="adjust-value">{valueName}</span>
      {/* Hidden rather than removed, so nothing shifts under the pointer mid-drag. */}
      <button
        type="button"
        className="adjust-reset"
        style={{ visibility: value === original ? 'hidden' : 'visible' }}
        onClick={() => onChange(original)}
        title="Reset"
        aria-label={`Reset ${label.toLowerCase()}`}
      >
        <RotateCcwIcon size={12} />
      </button>
    </>
  );
}

/** Background contrast, code contrast and letter thickness — each adjusts the whole theme at once and can always go back. */
export function AdjustSliders() {
  const {
    mode,
    assignments,
    chrome,
    contrast,
    setContrast,
    backgroundContrast,
    setBackgroundContrast,
    fontWeight,
    setFontWeight,
  } = useAssignments();
  const hasCodeColors = assignments.size > 0;
  const codeContrast = hasCodeColors ? contrast : 0;
  const { text, weakest } = measureContrast(mode, assignments, chrome);
  const weakestName = weakest.scope === null ? 'text' : (friendlyLabelFor(weakest.scope) ?? weakest.scope);
  const background = defaultBackgroundFor(mode, chrome);
  const atLimit = backgroundContrast > 0 && (background === '#000000' || background === '#ffffff');
  const range = { min: -CONTRAST_LIMIT, max: CONTRAST_LIMIT, step: 5, original: 0 };

  return (
    <div id="tour-adjust">
      <div className="adjust-sliders">
        <AdjustRow
          {...range}
          label="Background contrast"
          value={backgroundContrast}
          valueName={contrastName(backgroundContrast)}
          onChange={(v) => setBackgroundContrast(mode, v)}
        />
        <AdjustRow
          {...range}
          label="Code contrast"
          value={codeContrast}
          valueName={contrastName(codeContrast)}
          disabled={!hasCodeColors}
          title={
            hasCodeColors
              ? 'Picking a new color keeps the current look and re-centers this slider'
              : 'Color a token or pick a theme first'
          }
          onChange={(v) => setContrast(mode, v)}
        />
        <AdjustRow
          label="Letter thickness"
          value={fontWeight}
          original={REGULAR_WEIGHT}
          min={MIN_WEIGHT}
          max={MAX_WEIGHT}
          step={100}
          valueName={fontWeightName(fontWeight)}
          onChange={setFontWeight}
        />
      </div>
      <div className="adjust-notes">
        <span className="field-hint">
          Text {formatRatio(text)}
          {hasCodeColors && ` · weakest color ${formatRatio(weakest.ratio)}`}
          {atLimit && ` · background is pure ${background === '#000000' ? 'black' : 'white'}`}
        </span>
        {weakest.ratio < READABLE_CONTRAST && (
          <span className="field-hint contrast-low">
            ⚠ Hard to read: {weakestName} is below the recommended {READABLE_CONTRAST}:1.
          </span>
        )}
        {fontWeight !== REGULAR_WEIGHT && (
          <span className="field-hint">Many fonts only have regular and bold, so some steps can look the same.</span>
        )}
      </div>
    </div>
  );
}
