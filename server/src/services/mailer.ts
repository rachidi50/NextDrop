import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { EmailOutbox } from '../models/index.js';

type Template = 'verify' | 'reset' | 'invite' | 'trial_ending' | 'trial_ended' | 'sub_ending' | 'sub_ended' | 'payout' | 'code';
type L = 'fr' | 'en' | 'ar';
const T: Record<Template, Record<L, [subject: string, body: string]>> = {
  verify: {
    fr: ['Confirmez votre adresse e-mail', 'Bienvenue sur NextDrop. Confirmez votre adresse pour pouvoir lancer votre premier événement. Ce lien expire dans 24 heures.'],
    en: ['Confirm your email address', 'Welcome to NextDrop. Confirm your address so you can start your first event. This link expires in 24 hours.'],
    ar: ['أكّد بريدك الإلكتروني', 'مرحباً بك في NextDrop. أكّد بريدك لتتمكن من بدء أول حفل لك. تنتهي صلاحية الرابط بعد 24 ساعة.'],
  },
  reset: {
    fr: ['Réinitialisez votre mot de passe', 'Choisissez un nouveau mot de passe avec ce lien, valable 1 heure. Si vous n’avez rien demandé, ignorez ce message.'],
    en: ['Reset your password', 'Choose a new password with this link, valid for 1 hour. If you did not ask for this, ignore this message.'],
    ar: ['إعادة تعيين كلمة المرور', 'اختر كلمة مرور جديدة عبر هذا الرابط الصالح لمدة ساعة. إذا لم تطلب ذلك فتجاهل هذه الرسالة.'],
  },
  invite: {
    fr: ['{dj} vous invite sur NextDrop', '{dj} vous invite à gérer ses événements en direct. Créez votre mot de passe pour accepter. Ce lien expire dans 7 jours.'],
    en: ['{dj} invited you to NextDrop', '{dj} invited you to help run their live events. Create a password to accept. This link expires in 7 days.'],
    ar: ['{dj} يدعوك إلى NextDrop', 'يدعوك {dj} للمساعدة في إدارة حفلاته المباشرة. أنشئ كلمة مرور لقبول الدعوة. تنتهي صلاحية الرابط بعد 7 أيام.'],
  },
  trial_ending: {
    fr: ['Votre essai se termine dans {days} j', 'Choisissez un abonnement pour continuer à lancer des événements. Vos gains restent accessibles dans tous les cas.'],
    en: ['Your trial ends in {days} day(s)', 'Choose a plan to keep starting events. Your earnings stay available either way.'],
    ar: ['تنتهي فترتك التجريبية خلال {days} يوم', 'اختر اشتراكاً لمواصلة إطلاق الحفلات. تبقى أرباحك متاحة في جميع الأحوال.'],
  },
  trial_ended: {
    fr: ['Votre essai est terminé', 'Choisissez un abonnement pour créer et lancer de nouveaux événements. Vos gains et retraits restent accessibles.'],
    en: ['Your trial has ended', 'Choose a plan to create and start new events. Your earnings and withdrawals are still available.'],
    ar: ['انتهت فترتك التجريبية', 'اختر اشتراكاً لإنشاء حفلات جديدة وإطلاقها. تبقى أرباحك وسحوباتك متاحة.'],
  },
  sub_ending: {
    fr: ['Votre abonnement expire dans {days} j', 'Renouvelez-le pour continuer à lancer des événements sans interruption.'],
    en: ['Your subscription ends in {days} day(s)', 'Renew it to keep starting events without interruption.'],
    ar: ['ينتهي اشتراكك خلال {days} يوم', 'جدّده لمواصلة إطلاق الحفلات دون انقطاع.'],
  },
  sub_ended: {
    fr: ['Votre abonnement a expiré', 'Renouvelez-le pour créer et lancer de nouveaux événements. Vos gains restent accessibles.'],
    en: ['Your subscription has ended', 'Renew it to create and start new events. Your earnings are still available.'],
    ar: ['انتهى اشتراكك', 'جدّده لإنشاء حفلات جديدة وإطلاقها. تبقى أرباحك متاحة.'],
  },
  code: {
    fr: ['Votre code NextDrop : {code}', 'Saisissez le code {code} pour terminer la connexion. Il expire dans 10 minutes. Si ce n’est pas vous, changez votre mot de passe.'],
    en: ['Your NextDrop code: {code}', 'Enter the code {code} to finish signing in. It expires in 10 minutes. If this was not you, change your password.'],
    ar: ['رمز NextDrop الخاص بك: {code}', 'أدخل الرمز {code} لإتمام تسجيل الدخول. تنتهي صلاحيته بعد 10 دقائق. إن لم تكن أنت، فغيّر كلمة المرور.'],
  },
  payout: {
    fr: ['Votre retrait {id} : {status}', 'Le statut de votre retrait de {amount} DH a changé.'],
    en: ['Your withdrawal {id}: {status}', 'The status of your {amount} DH withdrawal has changed.'],
    ar: ['سحبك {id}: {status}', 'تغيّرت حالة سحبك البالغ {amount} درهم.'],
  },
};

const transport = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : null;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export async function sendMail(to: string, template: Template, locale: string, path: string, vars: Record<string, string | number> = {}) {
  const lang: L = locale === 'ary' || locale === 'ar' ? 'ar' : locale === 'en' ? 'en' : 'fr';
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
  const [subject, body] = T[template][lang].map(fill);
  const link = env.PUBLIC_APP_URL + path;
  if (!transport) {
    await EmailOutbox.create({ to, subject, text: body, link });
    if (env.NODE_ENV === 'development') console.log(`Email to ${to}: ${subject}`); // no mail server on this computer
    return;
  }
  // A mail outage must not fail the user's action; they can ask for the message again.
  transport.sendMail({
    from: env.MAIL_FROM, to, subject, text: `${body}\n\n${link}`,
    html: `<div dir="${lang === 'ar' ? 'rtl' : 'ltr'}" style="font:16px/1.6 sans-serif;max-width:480px"><p><b>NextDrop</b></p><p>${esc(body)}</p><p><a href="${esc(link)}">${esc(link)}</a></p></div>`,
  }).catch((e) => console.error('Email failed:', e.message));
}
