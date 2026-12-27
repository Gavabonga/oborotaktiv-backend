const { isEmailVerificationRequired } = require('./mailer');
function userToApi(user) {
  if (!user) return null;
  return {
    id: user.id,
    role: user.role,
    name: user.name,
    legalName: user.legal_name,
    displayName: user.display_name || user.name,
    companyType: user.company_type,
    region: user.region,
    publicId: user.public_id,
    verified: Boolean(user.verified),
    emailVerified: Number(user.email_verified) === 1 || !isEmailVerificationRequired(),
    rating: Number(user.rating) || 0,
    dealsCount: Number(user.deals_count) || 0,
    email: user.email,
    phone: user.phone,
    inn: user.inn,
    packageKey: user.package_key,
    packageStatus: user.package_status,
    packageExpires: user.package_expires,
  };
}

function listingToApi(listing) {
  if (!listing) return null;
  let specs = {};
  try { specs = listing.specs ? JSON.parse(listing.specs) : {}; } catch (error) { specs = {}; }
  return {
    id: listing.id,
    ownerId: listing.owner_id,
    type: listing.type,
    category: listing.category,
    subcategory: listing.subcategory,
    title: listing.title,
    description: listing.description,
    condition: listing.condition,
    specs,
    price: Number(listing.price),
    rentPeriod: listing.rent_period,
    deposit: listing.deposit === null ? null : Number(listing.deposit),
    location: listing.location,
    delivery: Boolean(listing.delivery),
    photoCount: listing.photo_count,
    video: Boolean(listing.video),
    instruction: Boolean(listing.instruction),
    docs: Boolean(listing.docs),
    status: listing.status,
    createdAt: listing.created_at,
    promoted: Boolean(listing.promoted_until && new Date(listing.promoted_until).getTime() > Date.now()),
    promotedUntil: listing.promoted_until || null,
  };
}

function messageToApi(message) {
  return {
    id: message.id,
    fromUserId: message.from_user_id,
    text: message.text,
    createdAt: message.created_at,
  };
}

function dealToApi(deal, messages = []) {
  if (!deal) return null;
  return {
    id: deal.id,
    listingId: deal.listing_id,
    sellerId: deal.seller_id,
    buyerId: deal.buyer_id,
    type: deal.type,
    status: deal.status,
    createdAt: deal.created_at,
    rental: deal.rental_start ? {
      start: deal.rental_start,
      end: deal.rental_end,
      amount: Number(deal.rental_amount),
      paymentDay: deal.payment_day,
      paymentStatus: deal.payment_status,
      nextPayment: deal.next_payment,
    } : null,
    messages: messages.map(messageToApi),
  };
}

function partnerRequestToApi(request) {
  return {
    id: request.id,
    dealId: request.deal_id,
    partnerId: request.partner_id,
    service: request.service,
    status: request.status,
    comment: request.comment,
    createdAt: request.created_at,
  };
}

function tariffToApi(tariff) {
  return {
    key: tariff.package_key,
    name: tariff.name,
    priceMonthly: tariff.price_monthly === null ? null : Number(tariff.price_monthly),
    priceYearly: tariff.price_yearly === null ? null : Number(tariff.price_yearly),
    listingsLimit: tariff.listings_limit,
  };
}

module.exports = { userToApi, listingToApi, messageToApi, dealToApi, partnerRequestToApi, tariffToApi };
