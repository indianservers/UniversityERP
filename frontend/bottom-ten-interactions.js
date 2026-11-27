// Presentation-only helpers for help search and wizard accessibility.
const search = document.getElementById('guide-search');
if (search) {
  const sections = [...document.querySelectorAll('.accordion')];
  let beforeSearch = new Map();
  let previous = '';
  search.addEventListener('input', () => {
    const query = search.value.trim().toLowerCase();
    if (query && !previous) beforeSearch = new Map(sections.map(section => [section, section.open]));
    let matches = 0;
    for (const section of sections) {
      const match = !query || section.textContent.toLowerCase().includes(query);
      section.hidden = !match;
      section.open = query ? match : Boolean(beforeSearch.get(section));
      if (match) matches++;
    }
    document.getElementById('guide-search-status').textContent = query
      ? matches ? `${matches} matching guide section${matches === 1 ? '' : 's'}.` : 'No guide sections match. Try another task or clear your search.'
      : '';
    if (query && matches) {
      const jump = document.createElement('a'); jump.href = '#guide-sections'; jump.textContent = ' View matching sections ↓';
      document.getElementById('guide-search-status').append(jump);
    }
    previous = query;
  });
}
const steps = [...document.querySelectorAll('button.step[data-step]')];
if (steps.length) {
  function syncCurrentStep() {
    for (const step of steps) {
      if (step.classList.contains('active')) step.setAttribute('aria-current', 'step');
      else step.removeAttribute('aria-current');
    }
  }
  for (const step of steps) {
    step.addEventListener('click', syncCurrentStep);
    step.addEventListener('keydown', event => {
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const index = steps.indexOf(step);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? steps.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + steps.length) % steps.length;
      steps[next].focus(); steps[next].click();
    });
  }
  new MutationObserver(syncCurrentStep).observe(document.getElementById('wizard-steps'), { subtree: true, attributes: true, attributeFilter: ['class'] });
  syncCurrentStep();
}
