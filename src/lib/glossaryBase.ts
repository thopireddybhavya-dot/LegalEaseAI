import type { GlossaryEntry } from '../types/legal';

export const CORE_LEGAL_GLOSSARY: GlossaryEntry[] = [
  {
    term: 'Indemnification',
    meaning: 'A contractual promise where one party compensates the other for losses, damages, or legal claims arising from specified events.',
    simpleExplanation: 'If your mistake causes someone else to get sued, you agree to pay their legal bills and any fines.',
    example: 'If you upload copyrighted photos to a software tool and the owner sues the software vendor, you must cover the vendor’s legal defense costs.',
  },
  {
    term: 'Limitation of Liability',
    meaning: 'A clause that caps the maximum monetary amount one party must pay the other if something goes wrong under the agreement.',
    simpleExplanation: 'A dollar ceiling on how much money you can win back if the other side messes up.',
    example: 'If a vendor loses your customer data and liability is capped at 3 months of fees, you can only recover 3 months of payments—not the full business loss.',
  },
  {
    term: 'Force Majeure',
    meaning: 'A provision excusing parties from performing contractual duties when extraordinary, unforeseeable events prevent performance.',
    simpleExplanation: 'A “major disaster” pass—neither side gets blamed for delays caused by things like earthquakes or wars.',
    example: 'If a hurricane destroys a warehouse, the supplier is excused from late delivery during the shutdown.',
  },
  {
    term: 'Automatic Renewal',
    meaning: 'A clause that extends a contract for another term unless a party sends written notice to cancel before a set deadline.',
    simpleExplanation: 'The contract renews itself unless you remember to cancel in time.',
    example: 'A 1-year software plan renews for another $48,000 if you forget to cancel 60 days before the end date.',
  },
  {
    term: 'Liquidated Damages',
    meaning: 'A pre-agreed fixed sum specified in a contract as compensation if a party breaches a certain obligation.',
    simpleExplanation: 'A flat penalty fee written into the contract so nobody has to argue over exact damages later.',
    example: 'Breaking an apartment lease early requires paying exactly two months’ rent as an exit fee.',
  },
  {
    term: 'Binding Arbitration',
    meaning: 'A private dispute resolution process where a neutral arbitrator makes a final, legally binding decision instead of a court jury.',
    simpleExplanation: 'You give up your right to go to regular court and agree to let a private judge decide disputes.',
    example: 'If you dispute a severance payout, you present your case to an arbitrator rather than filing a lawsuit in public court.',
  },
  {
    term: 'Material Breach',
    meaning: 'A serious failure to uphold a core part of a contract that undermines the agreement’s purpose.',
    simpleExplanation: 'Breaking a big, essential promise in the deal—not a tiny technical typo.',
    example: 'Refusing to pay rent for two months is a material breach; submitting a report an hour late usually is not.',
  },
  {
    term: 'Cure Period',
    meaning: 'A window of time after receiving written notice of a breach during which the breaching party can fix the issue without termination.',
    simpleExplanation: 'A “second chance” countdown to fix a mistake before the contract gets canceled.',
    example: 'A 30-day cure period lets a vendor repair a broken feature before the customer can legally terminate.',
  },
  {
    term: 'Non-Compete Covenant',
    meaning: 'An agreement restricting a party from working for or starting a competing business for a defined duration and geography after exit.',
    simpleExplanation: 'A rule stopping you from joining a rival company right after you leave your job.',
    example: 'A 12-month non-compete bars a departing product manager from joining a competing diagnostics startup for one year.',
  },
  {
    term: 'Non-Solicitation',
    meaning: 'A clause prohibiting a departing party from recruiting employees or pursuing clients of the former organization.',
    simpleExplanation: 'You cannot try to poach your old coworkers or take the company’s clients with you when you leave.',
    example: 'For 18 months after leaving, you cannot invite former teammates to join your new venture.',
  },
  {
    term: 'Intellectual Property',
    meaning: 'Creations of the mind protected by law, such as software code, inventions, trademarks, patents, and copyrighted materials.',
    simpleExplanation: 'Who owns the ideas, code, designs, and inventions made during the contract.',
    example: 'Under an IP assignment clause, software written for your employer belongs strictly to the company.',
  },
  {
    term: 'Governing Law',
    meaning: 'The state or national legal system specified to interpret and enforce the terms of the contract.',
    simpleExplanation: 'Which state or country’s rulebook settles arguments about what the contract means.',
    example: 'A Delaware governing law clause means Delaware contract law applies even if your office is in Seattle.',
  },
  {
    term: 'Residual Knowledge',
    meaning: 'General skills, ideas, or know-how retained naturally in a person’s unaided memory after reviewing confidential information.',
    simpleExplanation: 'You cannot copy secret files, but you do not have to erase general lessons your brain naturally remembers.',
    example: 'After partnership talks end, engineers may use general architectural habits learned in the industry as long as no trade secrets are copied.',
  },
  {
    term: 'At-Will Employment',
    meaning: 'An employment relationship that either the employer or employee can end at any time for any lawful reason.',
    simpleExplanation: 'Either side can end the job at any time, though severance or notice terms may still apply.',
    example: 'An employer can dismiss an employee without needing a formal cause, subject to any promised severance or notice.',
  },
];
