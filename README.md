# 🚀 Nextric Hire – AI Job Insight Assistant & Resume Generator

**Nextric Hire** is a cutting-edge SaaS AI platform that enables users to interact intelligently with job descriptions and auto-generate ATS-friendly resumes tailored to their profiles. It simplifies the job-seeking process by using Generative AI to extract deep insights from any JD and dynamically create resumes aligned with it.

Live here 👉 [nextric-hire.vercel.app](https://nextric-hire.vercel.app/)  
GitHub repo 👉 [github.com/Amansingh0807/Nextric-hire](https://github.com/Amansingh0807/Nextric-hire)

---

## 💡 What It Does

Nextric Hire empowers users to:
- Upload or paste a Job Description.
- Engage in real-time chat with an AI assistant to understand key insights and requirements from the JD.
- Automatically generate personalized, ATS-optimized resumes based on the user's data and the job role.
- Manage job descriptions and track their resume versions.
- Use a credit-based system for premium features.
- Pay securely using PayPal.

---

## 🌟 Features

- 🔐 Authentication with Clerk (Google, Email, Password)
- 📝 Add & Manage Job Descriptions
- 💬 Real-Time Chat with AI
- 💳 Credit-Based System for Usage
- 🤖 AI Prompting & Insights (Gemini AI)
- 💸 Payments via PayPal
- 🌐 Built with Next.js 15
- 🎨 Styled with Tailwind CSS & Shadcn UI
- 🛠️ Seamless Backend using Convex
- 🚀 Deployed on Vercel

---

## 🛠 **Tech Stack**

### **Frontend:**

![Next JS](https://img.shields.io/badge/Next-black?style=for-the-badge&logo=next.js&logoColor=white)  
![React](https://img.shields.io/badge/react-%2320232a.svg?style=for-the-badge&logo=react&logoColor=%2361DAFB)  
![TypeScript](https://img.shields.io/badge/typescript-%23007ACC.svg?style=for-the-badge&logo=typescript&logoColor=white)  
![TailwindCSS](https://img.shields.io/badge/tailwindcss-%2338B2AC.svg?style=for-the-badge&logo=tailwind-css&logoColor=white)  
![Shadcn UI](https://img.shields.io/badge/Shadcn_UI-%231C1C1C.svg?style=for-the-badge&logo=react&logoColor=white)  
![Radix UI](https://img.shields.io/badge/Radix_UI-%2320232a.svg?style=for-the-badge&logo=react&logoColor=%2361DAFB)

### **AI & Backend:**

![Convex](https://img.shields.io/badge/Convex-%230C0C0C.svg?style=for-the-badge&logo=vercel&logoColor=white)  
![Google Gemini AI](https://img.shields.io/badge/Google_Gemini_AI-4285F4?style=for-the-badge&logo=google&logoColor=white)  
![LangChain](https://img.shields.io/badge/LangChain-0A192F?style=for-the-badge&logo=code&logoColor=white)  
![Axios](https://img.shields.io/badge/Axios-5A29E4?style=for-the-badge&logo=axios&logoColor=white)

### **Authentication & Payments:**

![Clerk](https://img.shields.io/badge/Clerk-%23000000.svg?style=for-the-badge&logo=clerk&logoColor=white)  
![PayPal](https://img.shields.io/badge/PayPal-00457C?style=for-the-badge&logo=paypal&logoColor=white)

### **UI Enhancements & Tools:**

![Date-Fns](https://img.shields.io/badge/Date--Fns-%23000000.svg?style=for-the-badge&logo=calendar&logoColor=white)  
![Lucide Icons](https://img.shields.io/badge/Lucide_Icons-%23000000.svg?style=for-the-badge&logo=react&logoColor=white)  
![CLSX](https://img.shields.io/badge/clsx-%2320232a.svg?style=for-the-badge&logo=code&logoColor=white)  
![Class Variance Authority](https://img.shields.io/badge/CVA-%2320232a.svg?style=for-the-badge&logo=code&logoColor=white)  
![Tailwind Merge](https://img.shields.io/badge/Tailwind_Merge-%2338B2AC.svg?style=for-the-badge&logo=tailwind-css&logoColor=white)  
![Tailwind Animate](https://img.shields.io/badge/Tailwind_Animate-%2338B2AC.svg?style=for-the-badge&logo=tailwind-css&logoColor=white)  
![React Resizable Panels](https://img.shields.io/badge/React_Resizable_Panels-%2320232a.svg?style=for-the-badge&logo=react&logoColor=%2361DAFB)  
![Sonner](https://img.shields.io/badge/Sonner_Notifications-%23000000.svg?style=for-the-badge&logo=bell&logoColor=white)

### **Deployment:**

![Vercel](https://img.shields.io/badge/vercel-%23000000.svg?style=for-the-badge&logo=vercel&logoColor=white)


## 💚 Open Source Contributions Welcome!

Nextric Hire is an open-source project, and we welcome contributions and sponsorships from the community!

👉 **Repo:** [https://github.com/Amansingh0807/Nextric-hire](https://github.com/Amansingh0807/Nextric-hire)

Whether it's improving UI/UX, optimizing AI prompts, or refining backend logic — feel free to open a PR or raise an issue. We value your input!

---

## 🧭 Contribution Guide

To contribute:
1. Fork the repository.
2. Clone your fork.
3. Create a new branch: `git checkout -b feature/your-feature-name`
4. Make your changes and commit: `git commit -m "feat: add your feature"`
5. Push to your fork: `git push origin feature/your-feature-name`
6. Open a Pull Request from your fork to `master`.

Need help? Open an issue or reach out via discussions on GitHub.

---

## Local Development Configuration

The app uses Clerk identities to authenticate Convex requests. Enable the
Convex integration in Clerk, then set the Clerk Frontend API URL on each Convex
deployment:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-clerk-frontend-api
```

Set these additional variables in the Convex deployment before using payments:

- `PAYPAL_CLIENT_ID`
- `PAYPAL_CLIENT_SECRET`
- `PAYPAL_API_BASE_URL` (`https://api-m.sandbox.paypal.com` for sandbox)
- `PAYPAL_RETURN_URL` (the trusted absolute URL ending in `/verify-payment`)

The Next.js app also needs `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and
`NEXT_PUBLIC_CONVEX_URL` in its local environment. Never expose the PayPal
client secret to the browser. After configuring the Convex environment, run
`npx convex dev` to sync the auth configuration.

Run the automated tests with `npm run test:once`.

## 📜 License

This project is licensed under the MIT License.

---

Built with ❤️ by [Aman Singh](https://github.com/Amansingh0807)
