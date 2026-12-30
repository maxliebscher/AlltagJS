// Short English headings by slug. A slug without one falls back to its own words.
const headings={
  riverside:'Fishing and landing gear',festival:'Village festival',
  period:'Station, street, garden and bath',
  cutting:'Cutting and pruning',hardware:'Hammers, pliers and spanners',tillage:'Soil and hand cultivation',
  enamel:'Enamelware',cellar:'Cellar and harvest',workshop:'Measuring and woodworking',
  preserve:'Preserving and storing food',laundry:'Laundry and ironing',potting:'Pots and propagation',
  irrigation:'Watering and spraying',carrying:'Carrying and transport',cookware:'Cookware',
  luggage:'Travelling luggage',pastime:'Reading, games and music',toilette:'Clothing, linen and toilet',seafaring:'Boat, bridge and deck gear',stokehold:'Boiler and engine room gear',service:'Office, table and pantry',
  packing:'Sacks, bales and packing',yardcare:'Yard care',waterworks:'Water supply',cafe:'Café terrace',
  joinery:'Joinery',maintenance:'Maintenance and repair',roadwork:'Roadwork',streettrade:'Street trade',
  cyclekit:'Cycle kit',storage:'Storage',cleaning:'Cleaning',orchard:'Orchard',fieldmeal:'Meals in the field',
  pottery:'Pottery workshop',excavation:'Excavation and survey',quay:'Quay and mooring',
  handcraft:'Traditional crafts',camp:'Camp and shelter',exhibition:'Exhibition and evening garden',platform:'Railway platform',cabinetry:'Cabinet furniture and candlelight',
  carriages:'Horse-drawn carriages',traffic:'Motor traffic',
  antique:'Classical antiquity',concert:'Concert platform',boats:'River boats',
  farmstead:'Farmyard around 1900',alley:'Old town lane',watercraft:'Working watercraft',carting:'Carts, drays and market booth',shopfront:'Shop front and entrance',travel:'Travelling about 1900',croft:'Crofts and smallholdings',bailey:'Castle yard and battery',orangery:'Tubs and rainwater',basement:'Kitchen, cellar and boiler room',tramway:'Electric tramway',motorcab:'Motor cab',mailroom:'Post room',newsstand:'News and book stall',hall:'Station hall and ticket office',avenue:'Clock, arc lamp and kiosk',lamplight:'Gas and electric lamps'
}
export const named=slug=>Object.hasOwn(headings,slug)
export const titleOf=slug=>named(slug)?headings[slug]:
  slug.charAt(0).toUpperCase()+slug.slice(1).replaceAll('-',' ')
