# How US sites pay robot deployment companies: billing and payment mechanics (checked 2026-12-15)

The owner asked how payment is made in real deployments today. This note is about the mechanics, not price levels. It was researched after the report was written, so the report does not cite it.

## Takeaway

Few companies publish how payment works. Of the AI-native companies in group A of the reference list, only Tutor Intelligence does, and only for how it counts hours. The detailed terms found are in the published customer agreements of Bear Robotics and Standard Bots, plus an older Knightscope agreement. Across those the pattern is:

- An agreement plus an order form.
- Invoices in advance (Standard Bots, Knightscope) or on the first business day of the month (Bear).
- Payment by ACH, wire or card, often charged automatically.
- Payment due on receipt (Bear) or 30 days after the invoice (Knightscope, 2021).
- A late charge of 1.5% a month.
- The vendor keeps title to the robot and can assign the contract to a lender.

## Cited findings

### How customers pay, and when

- **Bear Robotics** (contract document, updated 2026-01-09, https://www.bearrobotics.ai/legal):
  - Payment by "ACH, wire transfer, or credit card", and Bear may "automatically charge you".
  - Invoices "on the first business day of the month", "due and payable immediately upon … receipt".
  - Late payments carry 1.5% a month plus collection costs. The customer may not withhold or offset amounts.
- **Standard Bots** (contract document, undated, https://standardbots.com/standard-bots-leasing-terms):
  - "invoiced in advance", due on the stated due date; the number of days is not given.
  - Card authorization extends to "Standard Bots and its assignees".
  - Late payment: a 10% late charge plus 1.5% a month.
  - Credit check: the customer authorizes a review of its credit history.
  - A deposit may be required before the robot arrives.
- **Knightscope** (contract document, 2021 version; the pages now return 404, so this was read only in search snippets):
  - Customers pre-pay each term, due 30 days after the invoice.
  - Interest of 1.5% a month once a payment is more than 10 days late; suspension once an undisputed invoice is more than 60 days late.
  - A newer form allows monthly billing at a 10% premium, with the first and last months paid up front.
- **Locus Robotics** (company page, https://locusrobotics.com/why-locus/robots-as-a-service): "billed annually in advance", per robot per year.

### Contract form

- An agreement plus an order form is the norm: Bear, Standard Bots, Knightscope, and Brain Corp (https://www.braincorp.com/service-agreement).
- **Bear:** the subscription starts when deployment is complete and renews automatically for one year unless notice is given 30 days before the end. Either side may cancel for convenience, but the customer pays a fee of "25% of the remaining value".
- **Standard Bots:** renews automatically. Ending early costs the present value of the remaining payments, discounted at 5% a year.
- **Tutor Intelligence:** month to month (company page, https://tutorintelligence.com/pricing).
- **Agility Robotics:** its large order is a "three-year term RaaS contract" (SEC filing, S-1/A, https://www.sec.gov/Archives/edgar/data/0002074973/000121390026120832/ea0312345-s1a1_agility.htm).
- **Typical range:** a Foley Hoag law-firm alert of 2026-10-15 says "Initial terms often run one to five years with automatic renewal" (press).

### Who is paid

- The deployment company invoices, but it often sells the contract to a lender.
  - Standard Bots may assign the agreement without consent or notice. After assignment it collects "solely for the benefit of the assignee" until the customer is told to pay the assignee directly (contract document).
  - Knightscope's FY2024 10-K names a "Referral Agreement with Dimension Funding LLC" (SEC filing, https://www.sec.gov/Archives/edgar/data/0001600983/000155837025004171/kscp-20241231x10k.htm). Its buying page said customers pay monthly "through our finance partner" after a credit application (snippet only).
- Mitsubishi HC Capital America does "assignment financing": the vendor gets the contract's value in cash up front (press, snippet only). It has had a joint agreement with Formic since 2024 (press, https://www.equipmentfa.com/news/38247/mitsubishi-hc-capital-america-signs-agreement-with-robots-as-a-service-provider).
- A lessor, First Financial, said robots-as-a-service payments can "come to First Financial", and that month-to-month deals are hard to finance (press, snippet only).
- Agility keeps title to the robots and recognizes revenue evenly over the term (SEC filing). No assignment of its receivables was found.

### What the invoice is based on

- **Tutor Intelligence** (company page, https://tutorintelligence.com/pricing): billable hours start "when operators choose to start a job on the robot's tablet", are counted to a fraction of a second, and time out after up to an hour of idle time. Picks are priced per pick; the page does not say how picks are counted.
- **Formic:** its site says "one flat monthly rate" with "Performance SLAs written into every Full Service agreement" (company page, https://formic.co/faq). In 2021 Formic charged hourly "only when that system is functioning" (press).
- **Flat fees:** Chef Robotics charges a flat yearly fee; Locus charges per robot per year; Agility charges a subscription.
- **Disputes over the bill:** Standard Bots requires billing disputes to be raised within 60 days. Bear has no dispute clause.
- **Uptime:** neither Bear nor Standard Bots publishes an uptime guarantee or service credits. Foley Hoag says uptime commitments such as 95% of scheduled hours, with service credits, are common (press).
- **Audit rights:** not found anywhere.

### Contrast: one-off integrator projects

- Guides describe milestone payments: 30% with the purchase order, 30% at design, 30% at runoff, 10% at final acceptance; also 10/80/10 (secondary summaries, snippets only).
- One robot maker's terms are 50% when the order is accepted and 50% when ready to ship (snippet only).
- Symbotic recognizes revenue as work progresses and is paid at project milestones (third-party summaries, not the 10-K text).

### Companies with real billing or payment terms

| Company | Billed on | When invoiced | How paid, and terms | Deposit or minimum | Source type |
|---|---|---|---|---|---|
| Bear Robotics | Subscription per order form | First business day of the month | ACH, wire or card, auto-charge; due on receipt; 1.5% a month late | 25% of remaining value if cancelled early | Contract document |
| Standard Bots | Recurring fee per order form | In advance | Card, assignees too; 10% late charge plus 1.5% a month; credit check | Possible deposit; present value of the rest of the term if ended early | Contract document |
| Knightscope | Annual subscription | In advance | Due 30 days after invoice; 1.5% a month late; finance partner for monthly payment | Activation fee when signed | Contract document (snippet only) |
| Tutor Intelligence | Robot-hours from the tablet; picks | Not stated | Not stated | $8K deposit; 80 hours a month minimum | Company page |
| Locus Robotics | Per robot per year | Annually in advance | Not stated | One-time setup fee per site | Company page |
| Agility Robotics | Subscription | Not stated | Not stated | Three-year term (large order) | SEC filing |

## Inferences

- (inference) Most published robot deployments are billed as a flat fee over a term, not by metered hours. Tutor Intelligence is the metered case, and its count is started by the site's own operator.
- (inference) The payment path is usually already taken by three things: a term contract with a cost to leave, an automatic charge, and often a lender that has bought the contract. A third party asking to sit in that path would be asking the lender as well as the two sides.
- (inference) A small operator can copy the billing form easily (an agreement, an order form, a card charged automatically). It cannot easily copy the lender; lessors say month-to-month deals are hard to finance.

## Gaps

- Net payment terms for any AI-native deployer: Ultra, CloudChef, Chef Robotics, Formic, Agility, Dyna, Avatar.
- Any published master agreement from the AI-native group A companies.
- How CloudChef or Formic measure billable hours today.
- Audit rights, or published remedies for disputes over usage counts. Uptime credit percentages.
- Agility's billing timing and payment terms: the S-1/A was read in summarized parts and does not appear to state them.
- Serve Robotics, Richtech Robotics and Symbotic payment-term wording: not reached.
- Whether Mitsubishi's assignment financing leaves the vendor liable if the customer stops paying.
- Reliability: Knightscope's agreement pages and the lender articles could not be opened, so those points rest on search snippets. The SEC filings were read through a tool that summarizes long pages, so a clause on payment terms could have been missed.
