# Wise Heads app

"Before you call a tradesman, ask a veteran."

Homeowners and landlords film a problem, an AI prepares a brief, and a retired master tradesperson holds a 15-minute video call and sends a Straight-Up Verdict: what's wrong, whose problem it is, a fair budget and what to ask tradesmen to quote for.

It is a web app that installs on phones: open it in Safari or Chrome and add it to the home screen. It then opens full screen with its own icon, like any other app.

## What's in here

| Folder or file | What it is |
|---|---|
| `public/` | The app people use: screens, icons, and the files that make it installable and work offline |
| `api/` | Small server functions: the AI brief, the verdict draft and Stripe payments. Your secret keys live here, never in the app |
| `supabase/schema.sql` | Sets up the database, sign-in rules and private storage for photos and video |
| `supabase/seed.sql` | Optional example cases, so the app isn't empty on day one |
| `.env.example` | The list of settings and keys the app needs |

It runs on four services. All have free or pay-as-you-go plans to start with:

- **Supabase**: database, sign-in by email, and file storage
- **Vercel**: hosts the app and the server functions on a web address
- **Anthropic**: the Claude API, which writes the AI briefs and verdict drafts
- **Stripe**: card payments for the £29 check and £14/month cover (optional at first)

## Setting it up (about an hour)

### 1. Put the code on GitHub
1. Create a free account at github.com and click **New repository**. Call it `wise-heads` and make it **Private**.
2. On the new repository page, click **uploading an existing file** and drag in everything from this folder.
3. Click **Commit changes**.

### 2. Create the database (Supabase)
1. Sign up at supabase.com and create a new project. Choose the **London** region so data stays in the UK.
2. Open **SQL Editor**, then **New query**. Paste in the whole of `supabase/schema.sql` and click **Run**.
3. Optional: do the same with `supabase/seed.sql` to add the example cases.
4. Nothing to do for the sign-in email at first. The app works with Supabase's standard email, which contains a sign-in link. A 6-digit code is better on iPhone, because the link opens in Safari rather than the installed app. To switch to codes later, connect your own email service (see the checklist below), then go to **Authentication > Emails > Templates** and add this line to the **Magic Link** and **Confirm signup** templates:
   `Your Wise Heads code is {{ .Token }}`
   New free Supabase projects can only edit these templates once your own email service is connected.
5. Go to **Project Settings > API** (or **API Keys**) and keep this page open. You need the **Project URL**, the **anon** (or publishable) key and the **service_role** (or secret) key.

### 3. Get a Claude API key (Anthropic)
Sign up at console.anthropic.com, add billing, and create an API key under **API Keys**.

### 4. Put the app online (Vercel)
1. Sign up at vercel.com with your GitHub account.
2. Click **Add New > Project** and import the `wise-heads` repository. Leave the framework as **Other**.
3. Open **Environment Variables** and add each setting from `.env.example` with your real values. Leave the Stripe ones out for now.
4. Click **Deploy**. Vercel gives you an address such as `wise-heads.vercel.app`.
5. Back in Supabase, go to **Authentication > URL Configuration** and set **Site URL** to that address.

### 5. Make yourself the admin
1. Open your app's address, sign in with your email (tap the link in the email Supabase sends you), and add your name.
2. In Supabase **SQL Editor**, run this with your own email address:
   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'you@example.com');
   ```
3. Reload the app. You'll now see **Veteran desk** and **Validation**.

To add veterans, ask them to sign in once. Then, on **Validation > Team**, change their role to **Veteran**.

### 6. Turn on payments (Stripe), when you're ready
Do this in Stripe's **test mode** first. The test card number is 4242 4242 4242 4242, with any future expiry date.
1. In Stripe, go to **Product catalogue** and create two products:
   - **One-off check**: £29, one-off. Copy its price ID (it starts with `price_`).
   - **Home cover**: £14, recurring monthly. Copy its price ID.
2. Go to **Developers > Webhooks** and add an endpoint: `https://YOUR-APP-ADDRESS/api/stripe-webhook`. Choose the events `checkout.session.completed`, `customer.subscription.updated` and `customer.subscription.deleted`, then copy the signing secret (it starts with `whsec_`).
3. In Vercel, add `STRIPE_SECRET_KEY`, `STRIPE_PRICE_CHECK`, `STRIPE_PRICE_COVER` and `STRIPE_WEBHOOK_SECRET`, then redeploy.

Until all four are set, the app tells homeowners that the team will be in touch about payment, so you can run concierge tests without card payments.

### 7. Put it on your phone
- **iPhone:** open your app's address in **Safari**, tap **Share**, then **Add to Home Screen**. A home-screen app on iPhone keeps its own sign-in, and email links always open in Safari, so sign in once in Safari, set a password on the **Account** page, then sign in inside the home-screen app with your email and password.
- **Android:** open it in **Chrome**, tap the menu, then **Install app**. The app's Account page also shows an Install button on Android.

## How it works

- **Homeowners** see Get a check and My checks. They film the problem, pay, and get their verdict. Afterwards they can enter a quote they receive and see how it compares with the veteran's budget.
- **Veterans** also see the Veteran desk: take a case, run the prep timer, book the call with a Teams, Meet or Zoom link, and send the verdict. The AI can draft the verdict from their notes.
- **Admins** also see Validation: the launch-plan metrics, the funnel, unit economics, a team list where roles are changed, and a case list where conversions to cover are ticked.

The database enforces who sees what. Homeowners see only their own cases. Veterans see every case and can only change cases they have taken. Photos and video are private and shown through links that expire after an hour.

## Before real customers use it

This is a working first version, ready for testing with friendly users. Before a public launch:

- [ ] **Email delivery:** Supabase's built-in email only sends a few messages an hour. Set up your own email service under **Authentication > SMTP Settings** (for example Resend, Postmark or SendGrid).
- [ ] **Legal pages:** add a privacy notice and terms of service and link them from the sign-in page. These must cover the 14-day cancellation right on the subscription, and that the advice is remote and not an inspection.
- [ ] **Data protection:** register with the ICO, decide how long videos are kept, and plan how to delete them.
- [ ] **Insurance:** professional indemnity insurance that covers the veterans' advice.
- [ ] **Veterans:** a vetting process, a contract, and a way of paying them. Payouts aren't automated yet.
- [ ] **Notifications:** nobody is told yet when a new case arrives or a verdict is ready. Email or text alerts are the obvious next feature.
- [ ] **Have a developer review it**, especially the security rules in `supabase/schema.sql`.
- [ ] **Upgrade the free plans** when you go live: Supabase's paid plan adds daily backups and larger uploads.

## Later: App Store and Google Play

The installable web app is enough for testing and early customers. To be listed in the app stores, wrap this same app with **Capacitor** (capacitorjs.com). That needs a Mac with Xcode for iPhone, Android Studio for Android, an Apple Developer account and a Google Play developer account. The screens and the server don't need to change.

## Running it on a computer (for developers)

```bash
npm install
npx vercel dev      # serves public/ and api/ at http://localhost:3000, with your .env values
```
