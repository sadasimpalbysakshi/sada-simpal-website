-- Rename the "Gifting" category to "Gift Hampers".
-- Run in Supabase -> SQL Editor. The web address (/collections/gifting) stays the same,
-- so existing links and Google results keep working.
update public.categories
   set name = 'Gift Hampers',
       description = 'Hampers for kids, weddings or any occasion — customise yours'
 where slug = 'gifting';
