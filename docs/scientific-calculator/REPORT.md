# Milven Examination Scientific Calculator

## Summary

Upgraded only the existing examination calculator from basic arithmetic to a full scientific calculator.

Preserved:

- Navy-blue calculator background and card shape.
- Gold operator buttons (`÷`, `×`, `−`, `+`).
- Green equals button.
- Red `AC` button.
- Existing number-button styling.
- Existing display block.
- Existing popup position (`.exam-calculator-panel` absolute below the toolbar at `right: 12px`).
- Existing toolbar calculator icon and open/close toggle behaviour.

No exam timers, answer saving, question navigation, submission logic, backend routes, database models or other application pages were changed.

## Calculator layout

- Panel width increased from `220px` to `300px`, with `max-width: calc(100vw - 24px)`.
- Scientific rows sit above the existing numerical keypad.
- Four-column grid with consistent button sizing and `4px` spacing.
- Buttons are `32px` high on normal viewports and `28px` high on short viewports (`max-height: 760px`).
- Utility row: `DEG`/`RAD`, `Ans`, Backspace `⌫`.
- Scientific controls: `sin`, `cos`, `tan`, `sin⁻¹`, `cos⁻¹`, `tan⁻¹`, `log`, `ln`, `√x`, `x²`, `x³`, `xʸ`, `10ˣ`, `eˣ`, `1/x`, `x!`, `π`, `e`, `(`, `)`, `%`, `+/−`.
- Existing keypad preserved: red `AC`, gold operators, white/20 number keys, green `=`.
- The card has a viewport-safe max-height with internal scrolling as a fallback on very short screens.

### Viewport measurements

Measured in headless Chromium with the real calculator component and examination spacing CSS:

| Viewport | Panel size | Bottom edge | Inside viewport | Button height | Grid gap | Overflow |
| --- | --- | ---: | --- | ---: | ---: | --- |
| 1440×900 | 300×514px | 690px | Yes | 32px | 4px | None |
| 1024×768 | 300×514px | 690px | Yes | 32px | 4px | None |
| 768×1024 | 300×514px | 690px | Yes | 32px | 4px | None |
| 390×844 | 300×514px | 690px | Yes | 32px | 4px | None |
| 390×667 | 300×454px | 630px | Yes | 28px | 4px | None |
| 360×640 | 300×436px | 612px | Yes | 28px | 4px | None |
| 320×568 | 296×364px | 540px | Yes | 28px | 4px | None |

## Safe evaluator

Added `apps/web/src/lib/scientificCalculator.js` containing a tokenizer and recursive-descent parser. It does not use `eval()` or `Function()`.

Supported behaviour:

- Operator precedence and right-associative powers.
- Unary positive/negative signs and negative exponents.
- Nested parentheses with automatic closing of unfinished functions on equals.
- Decimals and scientific notation, including keyboard entry such as `1.5e3`.
- Degree and radian trig mode, including inverse trig.
- Base-10 log, natural log, square root, square, cube, power, `10ˣ`, `eˣ`, reciprocal, factorial, Pi, Euler's number, percentages, `Ans`, and sign toggle.
- Multi-step calculations using the previous result/`Ans`.
- Guarded errors for divide-by-zero, invalid domains, invalid factorials, overflow and syntax errors.

## Verified scientific functions

Browser interaction checks used real button clicks and keyboard events:

| Function / behaviour | Input / action | Result |
| --- | --- | --- |
| Operator precedence | `2 + 3 × 4 =` | `14` |
| Parentheses | `(2 + 3) × 4 =` | `20` |
| Nested parentheses + power | `2 × (3 + (4 − 1)^2) =` | `24` |
| Decimal / negative | `0.5 + .25 =`, `5 − 8 =` | `0.75`, `−3` |
| `sin` / `cos` / `tan` | `sin 30`, `cos 60`, `tan 45` | `0.5`, `0.5`, `1` |
| `sin⁻¹` / `cos⁻¹` / `tan⁻¹` | `0.5`, `0.5`, `1` | `30`, `60`, `45` |
| `log` / `ln` | `log 100`, `ln e` | `2`, `1` |
| `√x` / `x²` / `x³` | `√9`, `5²`, `2³` | `3`, `25`, `8` |
| `xʸ` / `10ˣ` / `eˣ` | `2³`, `10³`, `e¹` | `8`, `1000`, `2.71828182846` |
| `1/x` / `x!` | reciprocal of `4`, `5!` | `0.25`, `120` |
| `π` / `e` | constant buttons | `3.14159265359`, `2.71828182846` |
| `%` / `+/−` | `50%`, sign toggle on `5` | `0.5`, `−5` |
| `Ans` | compute `2 + 3`, clear, `Ans + 4` | `9` |
| Multi-step | `2 + 3 =`, then `× 4 =` | `5`, then `20` |
| Backspace button | `123`, backspace, `4` | `124` |
| `DEG`/`RAD` toggle | `sin(π ÷ 2)` in RAD, restore DEG | `RAD`, `1`, restored `DEG` |
| Error handling | `1 ÷ 0 =`, `√(−9) =` | `Cannot divide by zero`, `Math error` |
| Error recovery | enter `7` after error | `7` |
| Keyboard expression | `(2+3)*4` + Enter | `20` |
| Keyboard scientific notation | `1.5e3+250` + Enter | `1750` |
| Keyboard Backspace / negative | `99⌫5`, `-5+2` | `95`, `−3` |
| Input protection | typing while another input is focused | calculator unchanged |
| Open/close toggle | close then reopen | panel hidden, reopened at `0` |

Additional number-first checks: `9` then `√x` → `3`; `30` then `sin` → `0.5`; `3` then `10ˣ` → `1000`.

## Tests and screenshots

Automated coverage:

- `apps/web/test/scientificCalculator.test.mjs`: evaluator maths, errors, formatting, all controls, safe-evaluator restrictions, responsive CSS and ExamTake integration.
- `apps/web/test/examHeaderNavigation.test.mjs`: updated calculator panel placement assertion to point to the extracted calculator component while retaining the unchanged popup positioning checks.

Screenshots and raw metrics:

- `desktop-1440.png`
- `mobile-390.png`
- `mobile-390x667.png`
- `metrics.json`

## Verification

- Frontend tests: **136 passed**
- Production build: **passed**
- Deployment uses the existing frontend-only CI/CD workflow.
