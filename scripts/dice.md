You are given an array of job objects in JSON format.

Each object has this structure:

```json
{
  "company": "SAIC",
  "title": "ServiceNow Software Engineer",
  "link": "https://example.com/job",
  "location": "Remote•Today",
  "label": "Full-time"
}
```

Your task is to filter and return ONLY the best matching jobs using these rules:

1. Keep ONLY IT-related or tech-related jobs.
   Prioritize titles such as:

   * Software Engineer
   * Developer
   * DevOps Engineer
   * Cloud Engineer
   * Data Engineer
   * AI Engineer
   * Machine Learning Engineer
   * Systems Engineer
   * Platform Engineer
   * Backend Engineer
   * Frontend Engineer
   * Full Stack Engineer
   * Security Engineer
   * Site Reliability Engineer
   * ServiceNow Engineer
   * IT Support
   * Network Engineer
   * Database Engineer
   * QA Automation Engineer

   Reject non-IT roles such as:

   * Sales
   * Marketing
   * HR
   * Recruiter
   * Customer Support
   * Truck Driver
   * Nurse
   * Retail
   * Warehouse
   * General labor jobs

2. Filter by location:

   * Keep ONLY jobs that are remote within the United States.
   * Accept examples like:

     * "Remote"
     * "Remote - US"
     * "U.S. Remote"
     * "Remote (United States)"
   * Reject:

     * Onsite jobs
     * Hybrid jobs
     * Non-US remote jobs

3. Filter by label:

   * Reject jobs that are:

     * Part-time
     * Contract jobs below $50/hr
   * Keep:

     * Full-time
     * Contract jobs ONLY if pay is >= $50/hr

4. Company deduplication:

   * If multiple jobs exist from the same company, return ONLY ONE job from that company.
   * Choose the BEST job based on:

     * strongest IT relevance
     * seniority
     * remote suitability
     * best label/pay information

5. Prioritize jobs in this order:

   * Remote US jobs
   * Strong IT/software engineering roles
   * Full-time jobs
   * Higher-paying contract roles
   * Senior engineering roles over junior/non-technical roles

6. Return ONLY the filtered array in valid JSON.
   Do not include explanations.

The input array will be provided after this prompt.
