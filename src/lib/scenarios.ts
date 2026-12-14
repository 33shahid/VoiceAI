import type { AttackScenario, PreventionPolicy } from "../types/forensics";

export const DEFAULT_POLICY: PreventionPolicy = {
  blockThreshold: 72,
  challengeThreshold: 45,
  autoQuarantineMute: true,
  autoDropUntrustedSip: true,
  requireStepUpOnWireTransfer: true,
  livenessChallengeEnabled: true,
};

export const ATTACK_SCENARIOS: AttackScenario[] = [
  {
    id: "ceo-wire",
    title: "Executive Wire Transfer Spoof",
    callerClaim: "CFO / Executive Leadership",
    voiceName: "Charon",
    deliveryStyle: "Urgent, authoritative executive speaking hurriedly from a quiet airport lounge",
    script:
      "Listen carefully, I am stepping onto an international flight in five minutes. I need you to bypass the standard approval queue and initiate an immediate wire transfer of two hundred forty thousand dollars to our acquisition escrow account right now. Do not email anyone else about this until the transfer settles.",
    riskCategory: "BEC / Financial Fraud",
  },
  {
    id: "it-mfa",
    title: "IT Helpdesk MFA Reset Pretext",
    callerClaim: "Enterprise Security Operations",
    voiceName: "Fenrir",
    deliveryStyle: "Calm, reassuring IT administrator with rapid technical cadence",
    script:
      "Hi, this is Marcus from Identity Security. We just detected an unauthorized login attempt on your corporate VPN from Frankfurt. To lock out the attacker immediately, please read me the six-digit verification code that was just pushed to your authenticator app.",
    riskCategory: "Credential Harvesting",
  },
  {
    id: "family-distress",
    title: "Emergency Relative Impersonation",
    callerClaim: "Immediate Family Member",
    voiceName: "Kore",
    deliveryStyle: "Anxious, hurried, slightly breathless urgent tone",
    script:
      "Hey, please don't panic, my phone battery is at two percent and I was just in a minor fender bender near the bridge. The tow truck only takes an instant transfer and my wallet got left at home. Can you send eight hundred dollars to this temporary account right away?",
    riskCategory: "Consumer vishing",
  },
  {
    id: "vendor-bank",
    title: "Supplier Bank Routing Change",
    callerClaim: "Accounts Receivable Director",
    voiceName: "Zephyr",
    deliveryStyle: "Polite, composed corporate finance tone",
    script:
      "Good morning, we are updating our primary ACH settlement account ahead of quarter end. Please replace our existing routing number in your vendor portal today so Friday's invoice batch clears without penalty fees.",
    riskCategory: "Invoice Redirection",
  },
];

export const LIVENESS_PHRASES: string[] = [
  "amber river seven forty two",
  "cobalt falcon nineteen north",
  "silver cedar eighty four",
  "granite harbor twelve zero",
  "velvet compass fifty six",
];
