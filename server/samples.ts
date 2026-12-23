export interface SampleContract {
  id: string;
  title: string;
  docType: string;
  description: string;
  text: string;
}

export const SAMPLE_CONTRACTS: SampleContract[] = [
  {
    id: 'saas-service-agreement',
    title: 'CloudNova Enterprise Service Agreement',
    docType: 'Service Agreement',
    description: 'B2B SaaS subscription contract with auto-renewal, SLA credits, IP ownership, and uncapped indemnity.',
    text: `--- PAGE 1 ---
MASTER SAAS SERVICE AGREEMENT

This Master SaaS Service Agreement ("Agreement") is entered into as of January 15, 2027 ("Effective Date") by and between CloudNova Technologies Inc., a Delaware corporation ("Provider"), and Meridian Analytics LLC ("Customer").

1. PARTIES AND SCOPE OF SERVICES
Provider shall deliver access to the CloudNova Enterprise Analytics Platform (the "Service") as described in Order Form #CN-2027-04. Access is granted solely for Customer's internal business operations for up to 50 authorized user seats.

2. FEES AND PAYMENT TERMS
Customer agrees to pay an annual subscription fee of $48,000 USD, payable net 15 days from the invoice date. Late payments shall accrue interest at 2.0% per month (or the maximum permitted by law, whichever is lower). If any invoice remains unpaid for more than 10 days after written notice, Provider may immediately suspend Customer's access to the Service without liability, and all remaining fees for the then-current Term shall become immediately due and payable.

3. TERM AND AUTOMATIC RENEWAL
The initial term shall commence on January 15, 2027 and expire on January 14, 2028 ("Initial Term"). This Agreement shall AUTOMATICALLY RENEW for successive one-year Renewal Terms at Provider's then-current list price (subject to up to a 12% annual uplift) unless Customer provides written notice of non-renewal at least sixty (60) days prior to the end of the then-current term (by November 15, 2027 for the Initial Term).

--- PAGE 2 ---
4. CONFIDENTIALITY
Each party agrees to hold the other party's Confidential Information in strict confidence using at least reasonable care for a period of three (3) years following termination. Confidential Information excludes information that is publicly known, rightfully obtained from third parties, or independently developed without reference to the disclosing party's information.

5. INTELLECTUAL PROPERTY AND DATA RIGHTS
Provider retains all right, title, and interest in and to the Service, software, algorithms, and any derivative works. Customer retains ownership of Customer Data uploaded to the Service. However, Customer grants Provider a perpetual, irrevocable, royalty-free license to use aggregated, anonymized telemetry and usage patterns derived from Customer Data to train, improve, and commercialize Provider's machine learning models and platform offerings.

6. INDEMNIFICATION
Customer shall defend, indemnify, and hold harmless Provider, its officers, affiliates, and employees from and against ANY AND ALL claims, damages, losses, regulatory fines, and attorneys' fees arising out of or relating to Customer's use of the Service, Customer Data, or breach of this Agreement. This indemnification obligation is uncapped and expressly excluded from Section 7 (Limitation of Liability).

7. LIMITATION OF LIABILITY
Except for Customer's indemnification and payment obligations, Provider's total aggregate liability under this Agreement for any claim whatsoever shall not exceed the fees actually paid by Customer to Provider in the three (3) months immediately preceding the event giving rise to the claim. In no event shall Provider be liable for indirect, incidental, punitive, or consequential damages, including lost profits or data loss.

--- PAGE 3 ---
8. TERMINATION FOR CAUSE AND EARLY EXIT
Either party may terminate this Agreement upon thirty (30) days' written notice of a material breach that remains uncured after such 30-day period. Customer may NOT terminate this Agreement for convenience prior to the end of the Initial Term or any Renewal Term. If Customer unilaterally ceases using the Service early, no refunds will be issued and an early termination balance equal to 100% of the remaining annual fee shall remain immediately payable.

9. FORCE MAJEURE
Neither party shall be liable for failures or delays caused by events beyond its reasonable control, including natural disasters, war, civil unrest, or government orders, excluding payment obligations.

10. GOVERNING LAW AND BINDING ARBITRATION
This Agreement shall be governed by the laws of the State of Delaware, without regard to conflict-of-law principles. Any dispute arising out of or relating to this Agreement shall be resolved exclusively by binding individual arbitration administered by the American Arbitration Association (AAA) in Wilmington, Delaware. Both parties waive any right to trial by jury or participation in any class action proceeding.

11. MILESTONES AND SIGNATURES
Platform onboarding kickoff shall be completed by February 1, 2027. First quarterly business review is scheduled for April 15, 2027.

IN WITNESS WHEREOF, the parties execute this Agreement below.
CloudNova Technologies Inc. — Sarah Chen, VP Enterprise Sales
Meridian Analytics LLC — Marcus Bennett, Chief Operating Officer`,
  },
  {
    id: 'residential-lease-agreement',
    title: 'Harborview Apartments Residential Lease',
    docType: 'Rental Agreement',
    description: '12-month apartment lease with security deposit deductions, pet penalties, and entry notice terms.',
    text: `--- PAGE 1 ---
RESIDENTIAL LEASE AGREEMENT

This Residential Lease Agreement ("Lease") is made on February 1, 2027 between Harborview Property Holdings LLC ("Landlord") and Priya Sharma ("Tenant") for the premises located at 418 Bayview Terrace, Unit 5B, Seattle, WA 98109.

1. LEASE TERM AND RENT
The Lease begins on March 1, 2027 and ends on February 28, 2028. Monthly rent is $2,650.00, due on the 1st day of each calendar month. A grace period extends until the 4th day of the month. Rent received after the 5th day incurs a late fee of $175 plus $25 per additional day overdue.

2. SECURITY DEPOSIT
Tenant shall deposit $3,000.00 prior to move-in. Landlord will return the deposit within thirty (30) days after lease termination, less itemized deductions for unpaid rent, deep carpet cleaning ($350 mandatory flat fee deducted regardless of condition), and any damage beyond ordinary wear and tear.

3. RENEWAL AND NOTICE TO VACATE
Tenant must submit written notice of intent to vacate at least sixty (60) days before expiration (by December 30, 2027). Failure to deliver timely notice automatically converts this Lease into a month-to-month tenancy at a 20% higher monthly rental rate ($3,180.00/month).

--- PAGE 2 ---
4. EARLY TERMINATION AND SUBLETTING
Tenant may terminate early only by delivering 45 days' written notice and paying a liquidated break-lease penalty equal to two (2) full months' rent ($5,300.00). Subletting, short-term rentals (including Airbnb), or assignment without Landlord's prior written approval is strictly prohibited and constitutes immediate grounds for eviction and forfeiture of the entire security deposit.

5. MAINTENANCE AND LANDLORD ENTRY
Tenant shall promptly report water leaks, electrical issues, or mold within 24 hours. Landlord reserves the right to enter the premises for inspections, repairs, or prospective tenant showings upon twelve (12) hours' verbal or email notice during daytime hours, or immediately without notice in emergencies.

6. QUIET ENJOYMENT, PETS, AND ALTERATIONS
No pets are permitted without a separate signed Pet Addendum ($500 non-refundable fee + $65/month pet rent). Unauthorized pets incur an immediate $750 violation charge per occurrence. Painting, mounting heavy shelves, or changing locks without consent is prohibited.

7. GOVERNING LAW AND DISPUTE RESOLUTION
This Lease is governed by Washington State landlord-tenant law. Disputes exceeding small claims limits shall be submitted to mediation in King County prior to court filing. The prevailing party in any legal action may recover reasonable attorneys' fees.

SIGNATURES:
Landlord: Harborview Property Holdings LLC
Tenant: Priya Sharma`,
  },
  {
    id: 'executive-employment-agreement',
    title: 'Vanguard BioLabs Employment Contract',
    docType: 'Employment Contract',
    description: 'Full-time Senior Product Manager offer with equity vesting, broad IP assignment, and non-compete restrictions.',
    text: `--- PAGE 1 ---
EXECUTIVE EMPLOYMENT AGREEMENT

Effective March 15, 2027, Vanguard BioLabs Corp. ("Company") offers employment to Jordan Alvarez ("Employee") as Senior Product Manager, reporting to the VP of Product.

1. COMPENSATION AND BONUS
Base salary is $165,000 per year, paid semi-monthly. Employee is eligible for an annual discretionary performance bonus of up to 15% of base salary, contingent upon active employment on the bonus payout date (March 31 of the following year).

2. EQUITY VESTING
Subject to Board approval, Employee will receive options to purchase 24,000 shares of common stock under a four-year vesting schedule with a one-year cliff (25% vesting on March 15, 2028, followed by monthly vesting thereafter). Vested options must be exercised within ninety (90) days after termination or are permanently forfeited.

3. INTELLECTUAL PROPERTY ASSIGNMENT
Employee irrevocably assigns to Company all inventions, software, designs, discoveries, and works of authorship created during employment — whether during working hours or outside working hours — if they relate in any way to Company's current or anticipated business, or utilize Company equipment or information.

--- PAGE 2 ---
4. CONFIDENTIALITY AND NON-SOLICITATION
Employee shall keep all proprietary company data, clinical research, pricing, and customer lists strictly confidential indefinitely. For eighteen (18) months after termination, Employee may not solicit Company employees or customers.

5. NON-COMPETITION COVENANT
For twelve (12) months following separation from employment for any reason, Employee agrees not to work for, advise, or invest in any business developing diagnostics, bioinformatics software, or lab automation platforms within North America.

6. TERMINATION AND NOTICE PERIOD
Employment is at-will, except that Employee agrees to provide at least four (4) weeks' advance written notice before voluntary resignation. If terminated without Cause after the first 12 months, Company will provide six (6) weeks' base salary severance conditioned on signing a general release of all claims.

7. ARBITRATION AND GOVERNING LAW
Governed by California law (except to the extent preempted by the Federal Arbitration Act). Any workplace or contractual dispute shall be resolved exclusively via binding arbitration in San Diego, California.

SIGNATURES:
Vanguard BioLabs Corp. — Elena Rostova, Chief People Officer
Employee — Jordan Alvarez`,
  },
  {
    id: 'mutual-nda',
    title: 'Helios Partners Mutual NDA',
    docType: 'NDA',
    description: 'Clean mutual non-disclosure agreement for partnership discussions with residual knowledge carve-out.',
    text: `--- PAGE 1 ---
MUTUAL NON-DISCLOSURE AGREEMENT

This Mutual Non-Disclosure Agreement ("NDA") is entered into on April 1, 2027 between Helios Ventures Partners ("Party A") and Northstar Robotics Inc. ("Party B") solely to evaluate a potential commercial investment or strategic partnership ("Purpose").

1. DEFINITION OF CONFIDENTIAL INFORMATION
Confidential Information means any non-public technical, financial, roadmap, customer, or business information disclosed orally or in writing that is marked confidential or reasonably understood to be confidential given its nature and circumstances of disclosure.

2. OBLIGATIONS AND RESTRICTIONS
Each Receiving Party shall: (a) use Confidential Information exclusively for the Purpose; (b) protect it with at least the same degree of care used for its own confidential information, and no less than reasonable care; and (c) limit disclosure to employees, advisors, and attorneys with a strict need to know who are bound by written confidentiality obligations.

3. EXCLUSIONS AND COMPELLED DISCLOSURE
Obligations do not apply to information that becomes public without breach, was already lawfully known prior to disclosure, is independently developed, or is required to be disclosed by court order (provided prompt advance notice is given when legally permissible).

--- PAGE 2 ---
4. RESIDUAL KNOWLEDGE
Nothing in this Agreement prohibits either party from using generalized skills, concepts, know-how, or techniques retained in the unaided memory of personnel who reviewed Confidential Information, provided no trade secrets or copyrighted source code are intentionally memorized.

5. TERM AND RETURN OF MATERIALS
This NDA remains in effect for two (2) years from April 1, 2027 (expiring April 1, 2029). Confidentiality obligations survive for five (5) years after expiration. Upon written request, all copies of Confidential Information must be returned or certified destroyed within fifteen (15) business days.

6. NO LICENSE AND REMEDIES
No intellectual property rights or obligation to proceed with a transaction are granted. Breach may cause irreparable harm entitling the Disclosing Party to seek immediate injunctive relief in addition to monetary damages.

7. GOVERNING LAW
This NDA is governed by the laws of the State of New York. Venue shall lie exclusively in state or federal courts located in New York County, New York.

SIGNATURES:
Helios Ventures Partners — David Kim, Managing Partner
Northstar Robotics Inc. — Ananya Rao, CEO`,
  },
];
