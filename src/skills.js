// Rule-based skill suggestions from education, job titles and duties. Suggestions are only ever ADDED when the user confirms them.
const CAT = { T: 'Technical Skills', S: 'Soft Skills', I: 'Industry Skills', O: 'Tools & Software', P: 'Programming Languages' };
const D = (label, re, list) => ({ label, re: new RegExp('\\b(?:' + re + ')', 'i'), skills: list.split(';').flatMap(g => { const [c, names] = g.split(':'); return names.split(',').map(n => [n.trim(), CAT[c]]); }) });
const DOMAINS = [
  D('IT and software', 'computer|software|information tech|informatics|programming|web dev|developer|ict\\b|\\bit support', 'T:Troubleshooting,Databases,Version Control,Software Testing,Agile Methodology;O:Microsoft Office,Git;P:Python,JavaScript,SQL;S:Problem Solving,Teamwork'),
  D('Networking and ICT support', 'network|cisco|telecom|systems admin|help ?desk|technical support', 'T:Networking,TCP/IP,Routers and Switches,Network Monitoring,Technical Support,Server Administration,Technical Documentation;O:Cisco,Linux,Windows Server;S:Problem Solving,Customer Service'),
  D('Cybersecurity', 'cyber|infosec|ethical hack|security analyst', 'T:Network Security,Vulnerability Assessment,Incident Response,Risk Assessment,Firewalls;O:Wireshark,SIEM Tools;S:Attention to Detail,Analytical Thinking'),
  D('Data and analytics', 'data|analytic|statistic|business intelligence', 'T:Data Analysis,Statistics,Data Visualization,Reporting;O:Microsoft Excel,Power BI,Tableau;P:SQL,Python,R;S:Analytical Thinking,Attention to Detail'),
  D('Accounting and finance', 'account|finance|audit|bookkeep|cpa|acca|\\btax|payroll', 'I:Financial Reporting,Bookkeeping,Budgeting,Accounts Payable,Accounts Receivable,Bank Reconciliation,Taxation,Auditing,IFRS;O:QuickBooks,Microsoft Excel,Sage;S:Attention to Detail,Integrity'),
  D('Banking and microfinance', 'bank|microfinance|sacco|loan|credit', 'I:Credit Analysis,Loan Processing,KYC and AML Compliance,Cash Management,Financial Analysis,Risk Assessment;S:Customer Service,Integrity'),
  D('Business and management', 'business|management|commerce|administration|operations', 'T:Project Management,Planning,Budget Management,Report Writing,Stakeholder Management;O:Microsoft Office;S:Leadership,Team Management,Problem Solving,Decision Making'),
  D('Project management', 'project|programme coordinator', 'T:Project Planning,Risk Management,Stakeholder Management,Budgeting,Reporting,Agile and Scrum;O:MS Project;S:Leadership,Communication'),
  D('Marketing and sales', 'marketing|sales|brand|advertis|promotion|business development', 'I:Digital Marketing,Social Media Management,Market Research,Lead Generation,Sales Reporting,Customer Relationship Management,Content Creation;O:Canva,Google Analytics;S:Negotiation,Communication,Persuasion'),
  D('Customer service and front office', 'customer|call cent|reception|front office|teller|cashier|hotel front', 'T:Customer Service,Complaint Handling,Cash Handling,Data Entry,Point of Sale;O:Microsoft Office;S:Communication,Active Listening,Conflict Resolution,Patience'),
  D('Retail', 'retail|shop|merchandis|supermarket|store', 'I:Merchandising,Stock Replenishment,Visual Merchandising,Cash Handling,Inventory Control;O:Point of Sale Systems;S:Customer Service,Teamwork'),
  D('Human resources', 'human resource|\\bhr\\b|recruit|talent|personnel', 'I:Recruitment and Selection,Employee Relations,Payroll Administration,Performance Management,Onboarding,HR Policies,Labour Law Compliance;O:HR Information Systems;S:Confidentiality,Communication'),
  D('Education and teaching', 'educat|teach|lecturer|tutor|school|curriculum|pedagog', 'I:Lesson Planning,Classroom Management,Curriculum Delivery,Assessment and Grading,Mentoring,Learner Engagement;O:Google Classroom,Microsoft Office;S:Communication,Patience,Adaptability'),
  D('Healthcare and nursing', 'nurs|clinical|medical|health|midwif|patient|pharmac|laborator|public health', 'I:Patient Care,Vital Signs Monitoring,Infection Control,Medical Records,Medication Administration,First Aid,Health Education;S:Compassion,Teamwork,Attention to Detail'),
  D('Civil engineering and construction', 'civil|construction|quantity survey|building|architect|surveying', 'T:Site Supervision,Construction Safety,Project Scheduling,Bills of Quantities,Technical Drawing,Contract Administration;O:AutoCAD,Microsoft Project;S:Teamwork,Problem Solving'),
  D('Mechanical and electrical trades', 'mechanic|electrical|electronic|mechatronic|automotive|technician|artisan|plumb|weld|fitter', 'T:Maintenance and Repair,Fault Diagnosis,Preventive Maintenance,Equipment Inspection,Technical Drawings,Health and Safety;S:Problem Solving,Attention to Detail,Teamwork'),
  D('Logistics and supply chain', 'logistic|supply chain|procure|transport|driver|warehouse|stores|inventory|fleet', 'I:Inventory Management,Procurement,Supplier Management,Warehouse Operations,Route Planning,Stock Control,Transport Documentation;O:Microsoft Excel;S:Organisation,Time Management'),
  D('Hospitality and food', 'hospitality|catering|chef|cook|hotel|tourism|restaurant|culinary|food|baker', 'I:Food Preparation,Food Safety and Hygiene,Menu Planning,Kitchen Management,Cost Control,Event Catering;S:Time Management,Teamwork,Customer Service,Working Under Pressure'),
  D('Agriculture', 'agri|farm|horticult|crop|livestock|agronomy', 'I:Crop Production,Farm Management,Soil Management,Pest and Disease Control,Agribusiness,Irrigation,Livestock Management,Record Keeping;S:Planning,Teamwork'),
  D('Law and compliance', 'law|legal|advocate|paralegal|compliance', 'I:Legal Research,Legal Drafting,Contract Review,Case Management,Regulatory Compliance,Client Counselling;S:Confidentiality,Analytical Thinking,Communication'),
  D('Media and design', 'journal|media|public relations|graphic|design|video|photograph|communication', 'T:Content Writing,Editing,Photography,Graphic Design,Video Editing,Storytelling,Social Media;O:Adobe Photoshop,Canva,Adobe Premiere;S:Creativity,Communication'),
  D('Security and defence', 'soldier|military|security|police|army|guard|defen[cs]e|navy|air force', 'I:Security Operations,Patrol and Surveillance,Access Control,Incident Reporting,Emergency Response,Risk Assessment;S:Discipline,Leadership,Teamwork,Physical Fitness,Working Under Pressure'),
  D('NGO and community development', 'social work|community|ngo|development|monitoring and evaluation|humanitarian|counsel', 'I:Community Engagement,Monitoring and Evaluation,Grant Writing,Project Coordination,Stakeholder Engagement,Data Collection,Training and Facilitation;S:Communication,Empathy,Report Writing'),
  D('Office administration', 'secretar|clerk|office admin|personal assistant|records|executive assistant', 'T:Records Management,Calendar Management,Minute Taking,Data Entry,Filing,Business Correspondence;O:Microsoft Word,Microsoft Excel,Microsoft Outlook;S:Confidentiality,Organisation,Time Management'),
  D('Science and research', 'biolog|chemist|physic|research|science|laborator', 'T:Laboratory Techniques,Data Collection,Research Methodology,Statistical Analysis,Equipment Calibration,Scientific Writing;S:Attention to Detail,Analytical Thinking')
];
const GENERIC = [['Communication', CAT.S], ['Teamwork', CAT.S], ['Time Management', CAT.S], ['Problem Solving', CAT.S], ['Adaptability', CAT.S], ['Attention to Detail', CAT.S], ['Microsoft Office', CAT.O]];
const ACR = new Set(['sql', 'aws', 'gcp', 'seo', 'css', 'html', 'php', 'itil', 'ccna', 'ccnp', 'vpn', 'bgp', 'ospf', 'ifrs', 'ci/cd', 'ui/ux', 'tcp/ip', 'api', 'c++', 'c#', '.net']);
const PROG = new Set(['python', 'java', 'javascript', 'typescript', 'php', 'c++', 'c#', 'sql', 'html', 'css']);
const TOOLS = new Set(['excel', 'power bi', 'tableau', 'figma', 'git', 'docker', 'kubernetes', 'linux', 'cisco', 'aws', 'azure', 'gcp', 'react', 'node.js', 'mysql', 'postgresql', 'mongodb']);
const pretty = k => ACR.has(k) ? k.toUpperCase() : k.replace(/(^|[\s/-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

function suggest(cv, hints) {
  const have = new Set((cv.skills || []).map(s => String(s.name || '').trim().toLowerCase()).filter(Boolean));
  const edu = (cv.education || []).map(e => [e.qualification, e.field, e.coursework].join(' ')).join(' | ').toLowerCase();
  const titles = [cv.target && cv.target.job, cv.personal && cv.personal.title, ...(cv.experience || []).map(e => e.title)].join(' | ').toLowerCase();
  const duties = (cv.experience || []).map(e => [e.responsibilities, e.achievements].join(' ')).join(' | ').toLowerCase();
  const out = [], seen = new Set(have);
  const add = (name, category, reason) => { const k = name.toLowerCase(); if (!k || seen.has(k)) return; seen.add(k); out.push({ name, category, reason }); };
  // 1. Tools and skills the user already mentioned in their own work duties
  (hints || []).forEach(k => { if (new RegExp('(^|[^a-z0-9])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z0-9])').test(duties)) add(pretty(k), PROG.has(k) ? CAT.P : TOOLS.has(k) ? CAT.O : CAT.T, 'You mentioned this in your work experience'); });
  // 2. Domain matches from education, job titles and duties
  const scored = DOMAINS.map(d => {
    let score = 0, src = '', m;
    if ((m = edu.match(d.re))) { score += 3; src = `your education (${m[0].trim()})`; }
    if ((m = titles.match(d.re))) { score += 3; if (!src) src = `your job title or target role (${m[0].trim()})`; }
    if ((m = duties.match(d.re))) { score += 1; if (!src) src = 'your work duties'; }
    return { d, score, src };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 4);
  for (let i = 0; i < 6; i++) scored.forEach(x => { const s = x.d.skills[i]; if (s) add(s[0], s[1], `Common in ${x.d.label}, based on ${x.src}`); });
  if (out.length < 8) GENERIC.forEach(g => add(g[0], g[1], 'Valuable in most roles'));
  return out.slice(0, 24);
}
module.exports = { suggest, DOMAINS };
