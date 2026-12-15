export type Doc = { title: string; desc: string; intro: string; sections: [string, string[]][] };
export type DocKey = 'guide' | 'terms' | 'privacy' | 'refunds';
/** Long-form pages exist in French and English; Arabic and Darija readers get the French text. */
export const DOCS: Record<DocKey, { fr: Doc; en: Doc }> = {
  guide: {
    fr: { title: 'Guide : recevoir des demandes de musique et des pourboires par QR code au Maroc', desc: 'Comment un DJ au Maroc peut recevoir des demandes de musique et des pourboires avec un QR code : préparation, emplacement, tarifs, remboursement et déroulé de la soirée.',
      intro: 'Une application de demandes de musique pour DJ remplace les interruptions en cabine par une file d’attente : l’invité scanne un QR code, cherche un titre, puis l’envoie gratuitement ou avec un pourboire. Le DJ voit tout sur un seul écran et décide de ce qu’il joue.',
      sections: [
        ['Ce qu’il se passe quand un invité scanne le code', ['La page de l’événement s’ouvre dans le navigateur du téléphone. Il n’y a ni application à installer ni compte à créer.', 'L’invité cherche un titre ou un artiste et envoie sa demande. Si le titre est déjà demandé, son vote s’ajoute à la demande existante au lieu de créer un doublon.', 'Il peut booster sa demande avec un pourboire. Le montant augmente la priorité du titre, sans garantir son passage : le DJ garde le dernier mot.']],
        ['Préparer la soirée', ['Créez l’événement avec le nom, le lieu et l’heure, puis téléchargez le QR code en PNG pour un écran ou en SVG pour l’impression.', 'Choisissez si vous acceptez les demandes gratuites, le pourboire minimum et votre politique de remboursement. Cette politique est affichée aux invités avant le paiement.', 'Ajoutez à votre liste noire les titres ou artistes que vous ne jouez jamais.']],
        ['Où placer le QR code', ['Au bar, sur les tables, à l’entrée et sur un écran visible depuis la piste. Un code imprimé doit mesurer au moins 4 cm de côté pour une table, et environ un dixième de la distance de lecture pour une affiche.', 'Gardez un code foncé sur un fond clair et une marge vide autour. Testez-le avec un téléphone dans la lumière réelle du lieu.']],
        ['Combien garde le DJ', ['Sur un pourboire de 100 DH, le DJ garde 85 DH avec Starter (49 DH par mois, 15 % de commission), 92 DH avec Pro (99 DH par mois, 8 %) et 97 DH avec Elite (199 DH par mois, 3 %). Les éventuels frais du prestataire de paiement s’ajoutent une fois le contrat signé.', 'Pro devient plus avantageux que Starter à partir d’environ 715 DH de pourboires par mois, et Elite plus avantageux que Pro à partir de 2 000 DH par mois.']],
        ['Pendant le live', ['Acceptez, placez à suivre, lancez ou refusez chaque titre depuis la cabine, à la souris, au doigt ou au clavier.', 'Mettez les demandes en pause quand vous voulez construire votre set. Les invités en sont informés.', 'À la fin de la soirée, terminez l’événement : le code cesse d’accepter des demandes et les remboursements prévus par votre politique partent.']],
        ['Mariages et soirées privées', ['Pour un mariage, désactivez les pourboires visibles ou fixez un minimum adapté, et utilisez le filtre de titres explicites. Les votes suffisent souvent à connaître l’envie de la salle.']],
      ] },
    en: { title: 'Guide: taking song requests and DJ tips by QR code in Morocco', desc: 'How a DJ in Morocco can take song requests and tips with a QR code: setup, placement, pricing, refunds and running the night.',
      intro: 'A DJ song request app replaces interruptions at the booth with a queue: a guest scans a QR code, finds a song, and sends it for free or with a tip. The DJ sees everything on one screen and decides what to play.',
      sections: [
        ['What happens when a guest scans the code', ['The event page opens in the phone’s browser. There is no app to install and no account to create.', 'The guest searches for a song or artist and sends a request. If the song is already requested, their vote joins the existing request instead of creating a duplicate.', 'They can boost the request with a tip. The amount raises the song’s priority but does not guarantee it will be played: the DJ has the final say.']],
        ['Prepare the night', ['Create the event with its name, venue and time, then download the QR code as PNG for a screen or SVG for print.', 'Choose whether you accept free requests, the minimum tip and your refund policy. Guests see that policy before paying.', 'Add songs or artists you never play to your blacklist.']],
        ['Where to place the QR code', ['At the bar, on tables, at the entrance and on a screen visible from the floor. A printed code should be at least 4 cm wide on a table, and about one tenth of the reading distance on a poster.', 'Keep a dark code on a light background with an empty margin around it. Test it with a phone in the venue’s real lighting.']],
        ['How much the DJ keeps', ['On a 100 DH tip, the DJ keeps 85 DH with Starter (49 DH a month, 15% commission), 92 DH with Pro (99 DH a month, 8%) and 97 DH with Elite (199 DH a month, 3%). Any payment provider fees are added once a contract is signed.', 'Pro beats Starter from about 715 DH in monthly tips, and Elite beats Pro from 2,000 DH a month.']],
        ['During the live session', ['Accept, queue next, play or decline each song from the booth by mouse, touch or keyboard.', 'Pause requests when you want to build your set. Guests are told.', 'End the event when the night is over: the code stops accepting requests and the refunds your policy promises are sent.']],
        ['Weddings and private parties', ['For a wedding, hide tip totals or set a suitable minimum, and use the explicit song filter. Votes are often enough to read the room.']],
      ] },
  },
  terms: {
    fr: { title: 'Conditions d’utilisation', desc: 'Conditions d’utilisation de NextDrop.', intro: 'Projet de texte à faire valider par un avocat marocain avant toute mise en service commerciale. Les paiements sont actuellement simulés.',
      sections: [
        ['Le service', ['NextDrop permet à un DJ de recevoir des demandes de musique et des pourboires lors de ses événements. NextDrop n’organise pas les événements et ne diffuse aucune musique.', 'Le DJ est responsable des droits de diffusion, de ses autorisations et de ses obligations fiscales.']],
        ['Demandes et pourboires', ['Un pourboire augmente la priorité d’une demande. Il ne garantit ni que le titre sera joué, ni le moment de son passage.', 'La politique de remboursement de l’événement est affichée avant le paiement et ne peut plus changer après le premier pourboire.']],
        ['Abonnements', ['L’essai dure 30 jours, avec les fonctions Pro et une commission de 8 %, sans carte bancaire. Un seul essai est accordé par personne.', 'Les abonnements durent un mois et ne sont pas renouvelés automatiquement. Après expiration, le DJ ne peut plus créer ni lancer d’événements, mais garde l’accès à ses gains et à ses retraits.']],
        ['Commission et retraits', ['Le taux appliqué est celui en vigueur au moment du pourboire et reste inscrit sur la transaction. Un changement de taux ne modifie jamais les transactions passées.', 'Les gains deviennent disponibles après un délai de sécurité, puis peuvent être retirés vers un compte bancaire marocain au nom du DJ.']],
        ['Comportements interdits', ['Messages injurieux, usurpation d’identité, fraude au paiement, création de plusieurs comptes d’essai et tentative d’accès aux données d’autrui. Un compte peut être suspendu dans ces cas.']],
      ] },
    en: { title: 'Terms of use', desc: 'NextDrop terms of use.', intro: 'Draft to be reviewed by a Moroccan lawyer before any commercial launch. Payments are currently simulated.',
      sections: [
        ['The service', ['NextDrop lets a DJ receive song requests and tips at their events. NextDrop does not organize events and does not stream music.', 'The DJ is responsible for performance rights, permits and taxes.']],
        ['Requests and tips', ['A tip raises a request’s priority. It guarantees neither that the song will be played nor when.', 'The event’s refund policy is shown before payment and cannot change after the first tip.']],
        ['Subscriptions', ['The trial lasts 30 days with Pro features and an 8% commission, without a bank card. One trial per person.', 'Plans last one month and do not renew automatically. After expiry the DJ can no longer create or start events but keeps access to earnings and withdrawals.']],
        ['Commission and withdrawals', ['The rate in force when the tip is paid applies and is stored with the transaction. A rate change never alters past transactions.', 'Earnings become available after a safety period and can then be withdrawn to a Moroccan bank account in the DJ’s name.']],
        ['Prohibited behavior', ['Abusive messages, impersonation, payment fraud, multiple trial accounts and attempts to access other people’s data. Accounts can be suspended in these cases.']],
      ] },
  },
  privacy: {
    fr: { title: 'Confidentialité', desc: 'Les données que NextDrop collecte, pourquoi et pendant combien de temps.', intro: 'Projet de texte à faire valider, avec les déclarations prévues par la loi 09-08 auprès de la CNDP, avant toute mise en service commerciale.',
      sections: [
        ['Invités', ['Un cookie technique identifie votre téléphone pendant la soirée, afin d’afficher vos demandes et de limiter les abus. Votre surnom et votre dédicace sont facultatifs.', 'NextDrop ne demande ni votre e-mail ni votre numéro de téléphone.']],
        ['DJs', ['E-mail, nom de scène, téléphone, ville et profil servent à faire fonctionner le compte. Le RIB est chiffré et seuls ses quatre derniers chiffres sont affichés.', 'L’adresse IP sert à limiter les essais répétés sous une forme non réversible.']],
        ['Paiements', ['NextDrop ne reçoit et ne conserve jamais un numéro de carte. La saisie aura lieu chez le prestataire de paiement.']],
        ['Vos droits', ['Vous pouvez télécharger vos données et supprimer votre compte depuis les réglages. Les écritures comptables sont conservées sans identité.', 'Aucun cookie publicitaire ni outil de suivi tiers n’est utilisé.']],
      ] },
    en: { title: 'Privacy', desc: 'What NextDrop collects, why, and for how long.', intro: 'Draft to be reviewed, along with the filings required by Law 09-08 with the CNDP, before any commercial launch.',
      sections: [
        ['Guests', ['A functional cookie identifies your phone during the night, to show your requests and limit abuse. Your nickname and dedication are optional.', 'NextDrop asks for neither your email nor your phone number.']],
        ['DJs', ['Email, stage name, phone, city and profile are used to run the account. The RIB is encrypted and only its last four digits are shown.', 'Your IP address is used, in a non-reversible form, to limit repeated trials.']],
        ['Payments', ['NextDrop never receives or stores a card number. Card entry will happen with the payment provider.']],
        ['Your rights', ['You can download your data and delete your account from the settings. Accounting entries are kept without identity.', 'No advertising cookie or third-party tracker is used.']],
      ] },
  },
  refunds: {
    fr: { title: 'Remboursements', desc: 'Dans quels cas un pourboire envoyé avec NextDrop est remboursé.', intro: 'Chaque DJ choisit une politique par événement. Elle est affichée avant le paiement.',
      sections: [
        ['Les trois politiques', ['Remboursé si le DJ refuse la demande.', 'Remboursé si le DJ refuse la demande ou si le titre n’a pas été joué à la fin de l’événement.', 'Jamais remboursé : le pourboire est acquis au DJ, quel que soit son choix.']],
        ['Montant et délai', ['Le remboursement porte toujours sur le montant total payé. La commission de NextDrop est annulée.', 'Le délai dépendra du prestataire de paiement. En mode démo, le remboursement simulé est immédiat.']],
        ['Pourboires directs', ['Un pourboire envoyé sans titre est un geste de soutien et n’est pas remboursé, sauf erreur de paiement.']],
      ] },
    en: { title: 'Refunds', desc: 'When a tip sent with NextDrop is refunded.', intro: 'Each DJ picks one policy per event. It is shown before payment.',
      sections: [
        ['The three policies', ['Refunded if the DJ declines the request.', 'Refunded if the DJ declines the request or the song was not played by the end of the event.', 'Never refunded: the tip belongs to the DJ whatever they decide.']],
        ['Amount and timing', ['The full amount paid is always refunded. NextDrop’s commission is reversed.', 'Timing will depend on the payment provider. In demo mode, the simulated refund is immediate.']],
        ['Direct tips', ['A tip sent without a song is a gesture of support and is not refunded, except for payment errors.']],
      ] },
  },
};
