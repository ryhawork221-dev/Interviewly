You are given an array of job objects in JSON format.

Each object has this structure:

{
  "company": "SAIC",
  "title": "ServiceNow Software Engineer",
  "link": "https://example.com/job",
  "location": "Remote",
  "type": "Full-time",
  "salary": "USD 120,001.00 - 160,000.00 per year"
}

Your task is to filter and return ONLY the best matching jobs using these rules:

1. Keep ONLY IT-related, software-related, data-related, cloud-related, security-related, infrastructure-related, enterprise application, or technical consulting jobs.

Prioritize strong technical titles such as:

* Software Engineer
* Software Developer
* Application Developer
* Backend Engineer
* Frontend Engineer
* Full Stack Engineer
* Web Developer
* Programmer Analyst
* Data Engineer
* Data Architect
* Database Developer
* Database Engineer
* Cloud Engineer
* Cloud Architect
* DevOps Engineer
* Site Reliability Engineer
* Platform Engineer
* Systems Engineer
* Infrastructure Engineer
* Network Engineer
* Security Engineer
* Security Automation Engineer
* AI Engineer
* Machine Learning Engineer
* QA Automation Engineer
* ServiceNow Engineer
* Salesforce Developer
* SAP Developer
* Oracle Developer
* ERP Developer
* Integration Developer
* Middleware Engineer
* BPM Developer
* Low-Code / No-Code Application Developer
* Technical Architect
* Solutions Architect
* IT Support
* Technical Administrator

Also KEEP IT consulting, enterprise platform, and implementation roles when the title clearly involves technical delivery, development, configuration, architecture, integration, data migration, automation, or platform ownership.

Accept technical consulting / enterprise application titles such as:

* Salesforce Vlocity Developer
* Salesforce OmniStudio Developer
* SAP ABAP Developer
* SAP Technical Developer
* SAP BTP Solutions Architect
* SAP FICO Architect
* SAP SuccessFactors Consultant
* SAP EWM Lead
* Oracle ERP Data Conversion
* Oracle ERP Data Conversion Lead
* Oracle HCM Techno Functional
* ERP Application Specialist
* Workday Technical / Implementation / HRMS Lead
* Coupa Consultant / Solution Architect
* ServiceNow Developer / Admin / Consultant
* JIRA Developer / Admin
* EDI Developer
* IBM Sterling Integrator Developer
* Duck Creek Developer
* Quadient Inspire Engineer
* BPM Developer / Architect
* Mendix Developer
* Appian Developer
* Ivanti Developer
* PLM Engineer
* Teamcenter Developer
* Supabase Architect
* Middleware Specialist
* Infrastructure Middleware Specialist
* GCP Data Architect
* VMware Engineer
* HPC Systems Engineer
* SOAR Solutions Consultant
* CrowdStrike Analyst
* Technical Policies Specialist, if clearly security/compliance/IT policy related

Do NOT reject a job only because it contains words like:

* Consultant
* Specialist
* Analyst
* Architect
* Administrator
* Lead
* Manager

These titles can be kept IF the role is clearly IT, technical implementation, enterprise software, cloud, security, data, ERP, integration, infrastructure, or development related.

Reject non-IT or weakly technical roles such as:

* Sales
* Sales Manager
* Marketing
* HR
* Recruiter
* Technical Recruiter
* Customer Support
* Client Delivery Manager
* Client Delivery Director
* Service Delivery Manager, unless clearly hands-on IT engineering
* Project Manager, unless clearly technical and strongly IT-related
* Program Manager, unless clearly technical and strongly IT-related
* Change Management Lead, unless clearly technical platform implementation
* Instructional Designer
* Labeling Strategist
* LCM Manager
* Coordinator
* Corporate Counsel
* Claim Representative
* Inpatient Coder
* Nurse
* Retail
* Warehouse
* Truck Driver
* General labor jobs
* Pure business operations roles

2. Filter by location:

Keep ONLY jobs that are remote within the United States.

Accept locations such as:

* "Remote"
* "Remote - US"
* "U.S. Remote"
* "Remote (United States)"
* "Remote•Today"
* "Remote•Yesterday"
* "Remote•2d ago"

Reject locations that are clearly not fully remote or have onsite/hybrid requirements, such as:

* "Hybrid"
* "Remote or Hybrid"
* "Remote or Hybrid in ..."
* "Remote or [City, State]"
* "Remote or Dallas, Texas"
* "Remote to start"
* "Remote except onsite visits"
* "Remote with quarterly onsite"
* "Remote / Massachusetts Preferred" if preference appears restrictive
* "Locals Only"
* "Must be [state] residents only"
* Non-US remote jobs

Important: If the location says only "Remote" without country detail, assume it is acceptable unless the title explicitly indicates a non-US requirement.

3. Filter by label and pay:

Reject jobs that are:

* Part-time
* Internships
* Volunteer roles
* Contract jobs below $50/hr
* Contract jobs where pay is unknown, unless the role is exceptionally strong and clearly senior technical IT/software/cloud/data/security/enterprise-platform work

Keep jobs that are:

* Full-time
* Contract jobs with pay >= $50/hr
* Contract jobs with no pay listed ONLY if the role is highly relevant, senior, and technical

If the title includes pay, extract and use it. Examples:

* "$120/hr" => keep
* "$70/hr" => keep
* "$45/hr" => reject

If label contains both Full-time and Part-time, reject unless Full-time is clearly the primary role and Part-time is incidental.

4. Company deduplication:

If multiple jobs exist from the same company, return ONLY ONE job from that company.

Choose the BEST job based on:

* strongest IT/software/cloud/data/security/enterprise-platform relevance
* strongest hands-on technical delivery
* seniority
* full remote suitability
* full-time preference
* higher-paying contract roles
* clearer job title
* broader market relevance

When choosing between jobs from the same company:

* Prefer Full-time over Contract if both are similarly technical
* Prefer senior technical engineering/architecture roles over junior/admin/support roles
* Prefer developer/engineer/architect roles over analyst/manager/coordinator roles
* Prefer clear remote jobs over remote/hybrid/onsite-conditional jobs
* Prefer roles with pay >= $50/hr over contract roles with unknown pay
* Reject duplicate companies after selecting the best job

5. Prioritize jobs in this order:

1. Fully remote US jobs
2. Strong software engineering, data, cloud, DevOps, security, infrastructure, or enterprise application development roles
3. Full-time jobs
4. High-paying contract roles at or above $50/hr
5. Senior engineering, architecture, and implementation roles
6. Enterprise platform roles involving development, integration, migration, configuration, automation, or technical consulting
7. Technical analyst/specialist/admin roles only when clearly IT-related

6. Output requirements:

Return ONLY the filtered array in valid JSON.

Do not include explanations, markdown, comments, or extra text.

The input array will be provided after this prompt.