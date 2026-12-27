import type { Mail } from './smtp.ts';

const validFor = (days: number) => (days === 1 ? '24 Stunden' : `${days} Tage`);

export function invitationMail(input: {
  to: string;
  name: string;
  company: string;
  link: string;
  days: number;
}): Mail {
  return {
    to: input.to,
    subject: `Dein Zugang zu CrewStage bei ${input.company}`,
    text: `Hallo ${input.name},

${input.company} plant mit CrewStage. Über diesen Link legst du dein Passwort fest und meldest dich an:

${input.link}

Der Link gilt ${validFor(input.days)} und nur für dich.`,
  };
}

export function resetMail(input: { to: string; name: string; link: string; days: number }): Mail {
  return {
    to: input.to,
    subject: 'Neues Passwort für CrewStage',
    text: `Hallo ${input.name},

über diesen Link legst du ein neues Passwort fest:

${input.link}

Der Link gilt ${validFor(input.days)}. Wenn du kein neues Passwort wolltest, musst du nichts tun; dein bisheriges gilt weiter.`,
  };
}

export function testMail(to: string, sender: string): Mail {
  return {
    to,
    subject: 'Test-Mail von CrewStage',
    text: `Der E-Mail-Versand von ${sender} funktioniert.`,
  };
}
