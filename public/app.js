const form = document.getElementById('survey');
const wellbeing = document.getElementById('wellbeing');
const scoreLabel = document.getElementById('scoreLabel');
const steps = document.querySelectorAll('.step');
const thanks = document.getElementById('thanks');
const insightsSection = document.getElementById('insights');
const loadInsightsBtn = document.getElementById('loadInsights');
const anotherFeedbackBtn = document.getElementById('anotherFeedback');

wellbeing.addEventListener('input', ()=> scoreLabel.textContent = wellbeing.value);

// Wizard navigation
let currentStep = 0;
function showStep(index){
  steps.forEach((s,i)=>s.classList.toggle('active', i===index));
}
document.querySelectorAll('.next-btn').forEach(btn=>{
  btn.addEventListener('click', ()=>{ if(currentStep<steps.length-1){currentStep++; showStep(currentStep);} });
});
document.querySelectorAll('.prev-btn').forEach(btn=>{
  btn.addEventListener('click', ()=>{ if(currentStep>0){currentStep--; showStep(currentStep);} });
});
showStep(currentStep);

// Submit form
form.addEventListener('submit', async e=>{
  e.preventDefault();
  const concerns = Array.from(document.querySelectorAll('input[name=concern]:checked')).map(n=>n.value);
  const payload = {
    wellbeing_score: Number(wellbeing.value),
    concerns,
    free_text: document.getElementById('free_text').value.trim(),
    campus_area: document.getElementById('campus_area').value,
    year_level: document.getElementById('year_level').value
  };
  const res = await fetch('/api/submit',{
    method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload)
  });
  if(res.ok){
    form.parentElement.classList.add('hidden');
    thanks.classList.remove('hidden');
  } else alert('Failed to submit');
});

// Submit another feedback
anotherFeedbackBtn.addEventListener('click', ()=>{
  thanks.classList.add('hidden');
  form.parentElement.classList.remove('hidden');
  form.reset();
  wellbeing.value=5;
  scoreLabel.textContent=5;
  currentStep=0;
  showStep(currentStep);
});

// Load Insights (admin)
loadInsightsBtn.addEventListener('click', async ()=>{
  const username = prompt("Admin Username:");
  const password = prompt("Admin Password:");
  const res = await fetch('/api/insights',{
    headers:{'Authorization':'Basic '+btoa(username+':'+password)}
  });
  if(!res.ok) return alert('Access denied');
  const data = await res.json();
  insightsSection.classList.remove('hidden');

  // Weekly Trend
  new Chart(document.getElementById('weeklyChart').getContext('2d'),{
    type:'line',
    data:{ labels:data.weeklyTrend.map(w=>w.week), datasets:[{ label:'Avg Wellbeing', data:data.weeklyTrend.map(w=>w.avg), borderColor:'#0ff', backgroundColor:'rgba(0,255,255,0.2)', tension:0.3 }] }
  });
  // Distribution
  new Chart(document.getElementById('distChart').getContext('2d'),{
    type:'bar',
    data:{ labels:Object.keys(data.distribution), datasets:[{ label:'Count', data:Object.values(data.distribution), backgroundColor:'#0ff' }] },
    options:{ scales:{ y:{ beginAtZero:true } } }
  });
  // Top Concerns
  new Chart(document.getElementById('concernChart').getContext('2d'),{
    type:'bar',
    data:{ labels:data.topConcerns.map(c=>c.concern), datasets:[{ label:'Count', data:data.topConcerns.map(c=>c.count), backgroundColor:'#0cc' }] },
    options:{ indexAxis:'y', scales:{ x:{ beginAtZero:true } } }
  });
  // Sentiment
  new Chart(document.getElementById('sentimentChart').getContext('2d'),{
    type:'pie',
    data:{ labels:['Positive','Neutral','Negative'], datasets:[{ data:[data.sentiment.positive,data.sentiment.neutral,data.sentiment.negative], backgroundColor:['#0ff','#555','#f00'] }] }
  });
});
