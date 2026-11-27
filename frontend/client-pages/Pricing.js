import { PRICING, estimate } from './pricing-model.mjs';

const $ = id => document.getElementById(id);
const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(value);
const count = value => new Intl.NumberFormat('en-IN').format(value);
let annual = false;

function render() {
  if (!$('students').validity.valid) return;
  const students = Number($('students').value);
  const result = estimate(students, Number($('requests').value), annual);
  $('student-range').value = Math.min(1600, students);
  $('tier-badge').textContent = result ? `${result.tier.label} students` : '1,500+ students';
  $('total').textContent = result ? money(result.total) : 'Custom';
  $('base').textContent = result ? money(result.base) : 'Let’s talk';
  $('base-label').textContent = annual ? '(monthly equivalent)' : '';
  $('extra-label').textContent = result ? `${count(result.extra)} additional requests` : 'Additional requests';
  $('usage-price').textContent = result ? money(result.usage) : 'Tailored';
  $('billing-note').textContent = !result ? 'Request a quote for your students and expected usage.' : annual ? `${money(result.annualBase)} school plan / year + monthly request usage` : 'Monthly billing · additional requests at ₹20 / 1,000';
  $('estimate-cta').textContent = result ? 'Request access ↗' : 'Request a custom plan ↗';
  $('grow-price').textContent = money(499 * (annual ? 1 - PRICING.annualDiscount : 1));
  $('grow-note').textContent = annual ? 'Monthly equivalent · school plan billed annually' : 'Monthly billing · based on student count';
  $('tier-list').replaceChildren(...PRICING.tiers.map(tier => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'tier';
    item.setAttribute('aria-pressed', String(result?.tier === tier));
    const label = document.createElement('span'); label.textContent = `${tier.label} students`;
    const price = document.createElement('strong'); price.textContent = `${money(tier.price * (annual ? 1 - PRICING.annualDiscount : 1))} / mo`;
    item.append(label, price);
    item.addEventListener('click', () => { $('students').value = tier.max; render(); });
    return item;
  }));
}
$('students').addEventListener('input', render);
$('students').addEventListener('change', () => { if (!$('students').validity.valid) $('students').reportValidity(); });
$('student-range').addEventListener('input', event => { $('students').value = event.target.value; render(); });
$('requests').addEventListener('change', render);
document.querySelectorAll('[data-billing]').forEach(button => button.addEventListener('click', () => {
  annual = button.dataset.billing === 'annual';
  document.querySelectorAll('[data-billing]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  render();
}));
render();
