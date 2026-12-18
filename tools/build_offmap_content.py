# Builds server/offmap-content.js: 100 locations, 10 jobs each, with a category per location
# (Decoy mode hands the Weasel a different location from the same category).
import json

old = {name: jobs for name, jobs in json.load(open('/tmp/old_locs.json'))}

# Category + 2 extra jobs for each existing location
EXISTING = {
    'Airplane': ('travel', ['Nervous flyer', 'Passenger in the middle seat']),
    'Hospital': ('medical', ['Anesthesiologist', 'Hospital chaplain']),
    'Casino': ('night', ['Slot machine regular', 'Cashier in the cage']),
    'Movie Theatre': ('show', ['Person on their phone', 'Kid at a birthday party']),
    'Cruise Ship': ('water', ['Cruise director', 'Shore excursion guide']),
    'Hockey Arena': ('sport', ['Organist', 'Penalty box attendant']),
    'Police Station': ('law', ['Dispatcher', 'Person reporting a stolen bike']),
    'High School': ('school', ['Hall monitor', 'Drama club kid']),
    'Bank': ('work', ['Financial advisor', 'Person at the ATM']),
    'Restaurant': ('food', ['Busser', 'Couple on a first date']),
    'Beach': ('outdoor', ['Metal detector guy', 'Person with a bad sunburn']),
    'Space Station': ('extreme', ['Flight engineer', 'Robotics specialist']),
    'Supermarket': ('shop', ['Deli worker', 'Free sample lady']),
    'Wedding': ('party', ['Flower girl', 'Wedding crasher']),
    'Hotel': ('travel', ['Night auditor', 'Guest who lost their key']),
    'Pirate Ship': ('water', ['Stowaway', 'Treasure map reader']),
    'Zoo': ('outdoor', ['Gift shop clerk', 'Kid on a field trip']),
    'Gym': ('sport', ['Powerlifter', 'Person who never re-racks']),
    'Office': ('work', ['Office manager', 'Person microwaving fish']),
    'Military Base': ('extreme', ['Drill sergeant', 'Recruit']),
    'Ski Resort': ('outdoor', ['Snow groomer driver', 'Snowboard instructor']),
    'Circus': ('show', ['Tightrope walker', 'Cotton candy seller']),
    'Passenger Train': ('travel', ['Bartender in the dining car', 'Person sleeping on their bag']),
    'Art Museum': ('culture', ['Collector', 'Field trip teacher']),
    'Haunted House': ('show', ['Actor in a mask', 'Person who wants to leave']),
    'Farm': ('outdoor', ['Sheep shearer', 'Egg collector']),
    'Rock Concert': ('music', ['Guitar tech', 'Fan in the mosh pit']),
    'Car Dealership': ('shop', ['Detailer', 'Person trading in a lemon']),
    'Fire Station': ('law', ['Fire inspector', 'Station cook']),
    'Library': ('culture', ['Archivist', 'Person using the free Wi-Fi']),
    'Amusement Park': ('party', ['Photo booth worker', 'Kid too short for the ride']),
    'Airport Security': ('travel', ['Bag X-ray operator', 'Person with too many liquids']),
    'Bowling Alley': ('sport', ['Arcade attendant', 'League champion']),
    'Barbershop': ('service', ['Customer getting a shave', 'Apprentice barber']),
    'Coffee Shop': ('food', ['Person writing a novel', 'Regular with a usual']),
    'Dentist Office': ('medical', ['Dental assistant', 'Person with a toothache']),
    'Construction Site': ('work', ['Plumber', 'Flag person']),
    'Courtroom': ('law', ['Court clerk', 'Sketch artist']),
    'Campground': ('outdoor', ['RV owner', 'Person telling ghost stories']),
    'Submarine': ('extreme', ['Radio operator', 'Diver']),
    'TV Studio': ('media', ['Floor director', 'Teleprompter operator']),
    'Recording Studio': ('music', ['Guitarist', 'Songwriter']),
    'Video Game Tournament': ('media', ['Shoutcaster', 'Team manager']),
    'Hair Salon': ('service', ['Barber', 'Kid getting a first haircut']),
    'Laundromat': ('service', ['Person folding very slowly', 'Owner fixing a dryer']),
    'Gas Station': ('shop', ['Car wash attendant', 'Person buying lottery tickets']),
    'Prison': ('law', ['Parole officer', 'Prison barber']),
    'Nightclub': ('night', ['Bottle service server', 'Person who lost their friends']),
    'Golf Course': ('sport', ['Pro shop clerk', 'Person looking for lost balls']),
    'Water Park': ('water', ['Wave pool lifeguard', 'Kid who lost a sandal']),
    'Laboratory': ('medical', ['Lab tech', 'Safety officer']),
    'Post Office': ('service', ['Passport photographer', 'Person shipping a huge box']),
    'Car Wash': ('service', ['Person drying cars', 'Customer with a muddy truck']),
    'Theme Restaurant': ('food', ['Singing server', 'Dishwasher']),
    'Retirement Home': ('medical', ['Physiotherapist', 'Resident who sneaks out']),
    'Train Station': ('travel', ['Train driver', 'Person who missed their train']),
    'Spa': ('service', ['Nail technician', 'Couple on an anniversary']),
    'Bakery': ('food', ['Bread delivery driver', 'Person on a diet']),
    'University Lecture Hall': ('school', ['Dean', 'Student livestreaming']),
    'Antarctic Research Base': ('extreme', ['Meteorologist', 'Radio operator']),
}

NEW = [
    ('Aquarium', 'water', ['Marine biologist', 'Diver feeding fish', 'Tour guide', 'Kid tapping the glass', 'Gift shop clerk', 'Photographer', 'Security guard', 'Penguin keeper', 'Ticket seller', 'Couple on a date']),
    ('Bus', 'travel', ['Driver', 'Commuter', 'Student', 'Tourist with a map', 'Person eating chips', 'Transit cop', 'Senior with groceries', 'Person on a loud call', 'Mechanic', 'Fare inspector']),
    ('Car Rental Counter', 'travel', ['Agent', 'Customer in a rush', 'Upsell manager', 'Shuttle driver', 'Car cleaner', 'Business traveller', 'Family on vacation', 'Person who lost their licence', 'Insurance seller', 'Manager']),
    ('Taxi', 'travel', ['Driver', 'Drunk passenger', 'Tourist', 'Businessperson', 'Person going to the airport', 'Couple fighting', 'Dispatcher on the radio', 'Person who forgot their wallet', 'Pregnant passenger', 'Late wedding guest']),
    ('Mall', 'shop', ['Security guard', 'Store clerk', 'Mall walker', 'Teenager', 'Santa', 'Food court worker', 'Kiosk salesperson', 'Parent with a stroller', 'Janitor', 'Lost kid']),
    ('Hardware Store', 'shop', ['Clerk in an apron', 'Contractor', 'First-time homeowner', 'Key cutter', 'Paint mixer', 'Manager', 'Person returning a drill', 'Plumber', 'Cashier', 'Lumber yard worker']),
    ('Furniture Store', 'shop', ['Salesperson', 'Couple arguing about a couch', 'Delivery driver', 'Assembly guy', 'Kid in the ball pit', 'Interior designer', 'Cashier', 'Person napping on a bed', 'Manager', 'Student buying a desk']),
    ('Pet Store', 'shop', ['Clerk', 'Dog groomer', 'Fish expert', 'Kid begging for a hamster', 'Vet tech', 'Customer', 'Cashier', 'Snake owner', 'Manager', 'Puppy trainer']),
    ('Farmers Market', 'shop', ['Farmer', 'Beekeeper', 'Food truck cook', 'Busker', 'Shopper with a tote bag', 'Baker', 'Market manager', 'Chef buying produce', 'Dog walker', 'Kid with a balloon']),
    ('Pawn Shop', 'shop', ['Owner', 'Appraiser', 'Person selling a guitar', 'Collector', 'Security guard', 'Undercover cop', 'Bargain hunter', 'Person pawning a ring', 'Cashier', 'Regular']),
    ('Pizzeria', 'food', ['Pizza chef', 'Delivery driver', 'Cashier', 'Kid at a party', 'Manager', 'Dishwasher', 'Customer ordering pineapple', 'Food critic', 'Late-night student', 'Owner']),
    ('Food Truck', 'food', ['Cook', 'Cashier', 'Owner', 'Customer in line', 'Health inspector', 'Office worker on lunch', 'Event organizer', 'Generator guy', 'Influencer', 'Supplier']),
    ('Sushi Bar', 'food', ['Sushi chef', 'Server', 'Couple on a date', 'Businessperson', 'Apprentice', 'Food blogger', 'Customer who hates fish', 'Fish supplier', 'Manager', 'Regular']),
    ('Fast Food Drive-Thru', 'food', ['Cashier with a headset', 'Fry cook', 'Manager', 'Customer in a minivan', 'Late-night trucker', 'Teen on first shift', 'Person ordering for 12', 'Mystery shopper', 'Cleaner', 'Delivery driver']),
    ('Brewery', 'food', ['Brewmaster', 'Tour guide', 'Bartender', 'Beer snob', 'Person on a bachelor party', 'Keg delivery driver', 'Owner', 'Food truck cook', 'Designated driver', 'Trivia host']),
    ('Wine Tasting', 'food', ['Sommelier', 'Vineyard owner', 'Tourist', 'Bachelorette party', 'Server', 'Wine critic', 'Bus driver', 'Grape picker', 'Couple on an anniversary', 'Person who only drinks beer']),
    ('Buffet', 'food', ['Chef at the carving station', 'Server clearing plates', 'Person on their fourth plate', 'Cashier', 'Family with kids', 'Manager', 'Dishwasher', 'Senior tour group', 'Health inspector', 'Dessert lover']),
    ('Ice Cream Shop', 'food', ['Scooper', 'Owner', 'Kid', 'Parent', 'Teen on a date', 'Person asking for samples', 'Delivery driver', 'Cake decorator', 'Cashier', 'Person who is lactose intolerant']),
    ('Kids Birthday Party', 'party', ['Birthday kid', 'Parent host', 'Clown', 'Magician', 'Bouncy castle guy', 'Grandparent', 'Pizza delivery driver', 'Kid who cried', 'Party planner', 'Uncle filming everything']),
    ('Office Christmas Party', 'party', ['Boss', 'HR rep', 'Intern', 'DJ', 'Bartender', 'Person who drank too much', 'Secret Santa organizer', 'Caterer', 'Plus-one who knows nobody', 'Photographer']),
    ('Graduation', 'party', ['Graduate', 'Valedictorian', 'Proud parent', 'Principal', 'Photographer', 'Guest speaker', 'Teacher', 'Little sibling', 'Usher', 'Graduate who almost failed']),
    ('Funeral', 'party', ['Funeral director', 'Priest', 'Grieving widow', 'Distant cousin', 'Pallbearer', 'Florist', 'Organist', 'Person who came for the food', 'Lawyer reading the will', 'Old friend']),
    ('Baby Shower', 'party', ['Mom-to-be', 'Host', 'Grandma-to-be', 'Friend', 'Coworker', 'Dad-to-be hiding in the kitchen', 'Caterer', 'Game organizer', 'Photographer', 'Person who brought the wrong gift']),
    ('Bachelor Party in Vegas', 'night', ['Groom', 'Best man', 'Limo driver', 'Bouncer', 'Bartender', 'Friend who lost all his money', 'Hotel concierge', 'Card dealer', 'Wedding planner on the phone', 'Elvis impersonator']),
    ('Karaoke Bar', 'night', ['Host', 'Bartender', 'Person singing badly', 'Shy coworker', 'Regular', 'DJ', 'Server', 'Bachelorette party', 'Talent scout', 'Bouncer']),
    ('Comedy Club', 'show', ['Comedian', 'Heckler', 'Host', 'Bartender', 'Couple in the front row', 'Server', 'Sound tech', 'Talent booker', 'First-time open micer', 'Bouncer']),
    ('Magic Show', 'show', ['Magician', 'Assistant', 'Volunteer from the audience', 'Kid', 'Stage manager', 'Rabbit handler', 'Skeptic', 'Usher', 'Lighting tech', 'Ticket seller']),
    ('Broadway Musical', 'show', ['Lead actor', 'Understudy', 'Conductor', 'Usher', 'Costume designer', 'Stagehand', 'Theatre critic', 'Tourist', 'Box office clerk', 'Choreographer']),
    ('Escape Room', 'show', ['Game master', 'Team leader', 'Person who solves nothing', 'Actor in costume', 'Birthday group', 'Coworkers on a team build', 'Owner', 'Person who is claustrophobic', 'Puzzle designer', 'Receptionist']),
    ('Football Stadium', 'sport', ['Quarterback', 'Referee', 'Cheerleader', 'Coach', 'Fan with face paint', 'Beer vendor', 'Mascot', 'Sports reporter', 'Security guard', 'Groundskeeper']),
    ('Baseball Game', 'sport', ['Pitcher', 'Umpire', 'Peanut vendor', 'Fan with a glove', 'Announcer', 'Mascot', 'Bat boy', 'Scout', 'Coach', 'Kid getting an autograph']),
    ('Marathon', 'sport', ['Runner', 'Volunteer handing out water', 'Medic', 'Race official', 'Spectator with a sign', 'Photographer', 'Elite runner', 'Person in a costume', 'Police officer', 'Announcer']),
    ('Boxing Match', 'sport', ['Boxer', 'Referee', 'Trainer', 'Cutman', 'Ring girl', 'Promoter', 'Commentator', 'Judge', 'Fan in the front row', 'Bookie']),
    ('Tennis Tournament', 'sport', ['Player', 'Umpire', 'Ball kid', 'Line judge', 'Coach', 'Fan', 'Commentator', 'Strawberries vendor', 'Groundskeeper', 'Sponsor']),
    ('Yoga Retreat', 'sport', ['Instructor', 'Burnt-out executive', 'Chef', 'Massage therapist', 'Beginner', 'Influencer', 'Retreat owner', 'Meditation guru', 'Couple', 'Person who wants a burger']),
    ('Fishing Boat', 'water', ['Captain', 'Deckhand', 'Tourist', 'Seasick passenger', 'Cook', 'Marine biologist', 'Coast guard officer', 'Fishing guide', 'Kid', 'Photographer']),
    ('Lighthouse', 'water', ['Lighthouse keeper', 'Tourist', 'Historian', 'Photographer', 'Boat captain', 'Painter', 'Maintenance worker', 'Ghost hunter', 'Coast guard officer', 'Writer on a retreat']),
    ('Desert Island', 'outdoor', ['Castaway', 'Survival expert', 'Pilot of the crashed plane', 'Rich tourist', 'Rescue swimmer', 'Coconut collector', 'Journalist', 'Doctor', 'Kid', 'Person building a raft']),
    ('National Park', 'outdoor', ['Park ranger', 'Hiker', 'Tour bus driver', 'Wildlife photographer', 'Lost tourist', 'Geologist', 'Camper', 'Gift shop clerk', 'Search and rescue', 'Bear researcher']),
    ('Hiking Trail', 'outdoor', ['Hiker', 'Trail runner', 'Dog walker', 'Ranger', 'Bird watcher', 'Person with too much gear', 'Lost hiker', 'Photographer', 'Kid scout', 'Mountain biker']),
    ('Car Race', 'sport', ['Driver', 'Pit crew', 'Team owner', 'Flag waver', 'Commentator', 'Fan', 'Mechanic', 'Sponsor', 'Medic', 'Hot dog vendor']),
    ('Veterinary Clinic', 'medical', ['Vet', 'Vet tech', 'Receptionist', 'Owner with a sick cat', 'Dog groomer', 'Kid with a hamster', 'Farmer', 'Pet sitter', 'Pharmacist', 'Person with a snake']),
    ('Pharmacy', 'medical', ['Pharmacist', 'Pharmacy tech', 'Cashier', 'Customer with a cold', 'Senior picking up meds', 'Delivery driver', 'Manager', 'Person buying cough drops', 'Nurse', 'Sales rep']),
    ('Blood Donation Clinic', 'medical', ['Nurse', 'Donor', 'First-time donor', 'Person who fainted', 'Receptionist', 'Cookie server', 'Doctor', 'Volunteer', 'Driver', 'Lab tech']),
    ('Elementary School', 'school', ['Teacher', 'Principal', 'Student', 'Crossing guard', 'Lunch supervisor', 'Bus driver', 'Parent volunteer', 'Gym teacher', 'Kid who lost a tooth', 'Janitor']),
    ('Driving School', 'school', ['Instructor', 'Nervous student', 'Teenager', 'Examiner', 'Receptionist', 'Parent', 'Senior renewing their licence', 'Mechanic', 'Owner', 'Person who failed five times']),
    ('Science Fair', 'school', ['Student', 'Judge', 'Teacher', 'Parent who did the project', 'Winner', 'Kid with a volcano', 'Principal', 'Reporter', 'Janitor', 'Sponsor']),
    ('Spelling Bee', 'school', ['Speller', 'Pronouncer', 'Judge', 'Nervous parent', 'Coach', 'Host', 'Reporter', 'Kid who misspelled first', 'Champion', 'Audience member']),
    ('Newsroom', 'media', ['Editor', 'Reporter', 'Photographer', 'Intern', 'Anchor', 'Fact checker', 'Weather forecaster', 'Producer', 'Columnist', 'IT guy']),
    ('Podcast Studio', 'media', ['Host', 'Guest', 'Producer', 'Sound engineer', 'Sponsor rep', 'Intern', 'Fan', 'Co-host who interrupts', 'Video editor', 'Booker']),
    ('Movie Set', 'media', ['Director', 'Lead actor', 'Stunt double', 'Extra', 'Makeup artist', 'Catering', 'Boom operator', 'Camera operator', 'Producer', 'Person holding the clapboard']),
    ('Reality TV Show', 'media', ['Host', 'Contestant', 'Producer', 'Camera operator', 'Villain contestant', 'Therapist on set', 'Fan', 'Makeup artist', 'Judge', 'Contestant who got voted off']),
    ('Call Centre', 'work', ['Agent', 'Supervisor', 'Angry customer on the phone', 'Trainer', 'IT support', 'New hire', 'Quality monitor', 'Team lead', 'Person on a smoke break', 'Manager']),
    ('Warehouse', 'work', ['Forklift driver', 'Picker', 'Shift supervisor', 'Truck driver', 'Inventory clerk', 'Safety officer', 'Temp worker', 'Manager', 'Loader', 'Security guard']),
    ('Factory', 'work', ['Assembly line worker', 'Foreman', 'Quality inspector', 'Engineer', 'Maintenance tech', 'Union rep', 'Visitor on a tour', 'Plant manager', 'Shipping clerk', 'New hire']),
    ('Tech Startup', 'work', ['Founder', 'Developer', 'Designer', 'Investor', 'Intern', 'Office dog owner', 'Product manager', 'Barista in the office', 'Recruiter', 'Salesperson']),
    ('Job Interview', 'work', ['Interviewer', 'Candidate', 'HR manager', 'Receptionist', 'Hiring manager', 'Nervous candidate', 'Recruiter', 'Other candidate in the lobby', 'CEO stopping by', 'Assistant']),
    ('Real Estate Open House', 'work', ['Realtor', 'Buyer', 'Nosy neighbour', 'Home stager', 'Mortgage broker', 'Seller hiding upstairs', 'Inspector', 'Young couple', 'Investor', 'Person just here for cookies']),
    ('Board Meeting', 'work', ['CEO', 'CFO', 'Board member', 'Lawyer', 'Assistant taking notes', 'Investor', 'Person presenting', 'Person on mute', 'Consultant', 'Intern serving coffee']),
    ('City Hall', 'law', ['Mayor', 'Clerk', 'Councillor', 'Protester', 'Journalist', 'Person getting married', 'Security guard', 'Person paying a parking ticket', 'Intern', 'Lobbyist']),
    ('Border Crossing', 'law', ['Border officer', 'Traveller', 'Truck driver', 'Sniffer dog handler', 'Supervisor', 'Family on a road trip', 'Smuggler', 'Customs inspector', 'Tourist', 'Person with fruit in their car']),
    ('Jury Room', 'law', ['Jury foreman', 'Juror', 'Bailiff', 'Juror who wants to go home', 'Holdout juror', 'Court clerk', 'Juror who fell asleep', 'Juror taking notes', 'Alternate juror', 'Juror who knows a lawyer']),
    ('Bank Heist', 'law', ['Robber', 'Getaway driver', 'Hostage', 'Negotiator', 'Teller', 'SWAT officer', 'Bank manager', 'Hacker', 'Security guard', 'Reporter outside']),
    ('Wax Museum', 'culture', ['Sculptor', 'Tour guide', 'Tourist', 'Security guard', 'Kid', 'Photographer', 'Gift shop clerk', 'Actor pretending to be wax', 'Manager', 'Cleaner']),
    ('History Museum', 'culture', ['Curator', 'Tour guide', 'Archaeologist', 'Student on a field trip', 'Security guard', 'Tourist', 'Gift shop clerk', 'Historian', 'Donor', 'Kid touching exhibits']),
    ('Church', 'culture', ['Priest', 'Choir singer', 'Organist', 'Usher', 'Bride', 'Tourist', 'Person confessing', 'Altar server', 'Bake sale volunteer', 'Grandma in the front row']),
    ('Bookstore', 'culture', ['Clerk', 'Author signing books', 'Book club member', 'Student', 'Owner', 'Person reading without buying', 'Barista', 'Kid', 'Collector', 'Delivery driver']),
    ('Opera House', 'music', ['Soprano', 'Conductor', 'Usher', 'Patron in a tuxedo', 'Stagehand', 'Critic', 'Coat check', 'Violinist', 'Person who fell asleep', 'Costume designer']),
    ('Music Festival', 'music', ['Headliner', 'Fan', 'Security guard', 'Food vendor', 'Sound tech', 'Medic', 'Person who lost their phone', 'Photographer', 'Influencer', 'Festival organizer']),
    ('Jazz Club', 'music', ['Saxophonist', 'Singer', 'Bartender', 'Owner', 'Regular', 'Server', 'Couple on a date', 'Music critic', 'Bouncer', 'Piano player']),
    ('Dance Studio', 'music', ['Instructor', 'Student', 'Parent', 'Receptionist', 'Owner', 'Competition dancer', 'Choreographer', 'Beginner with two left feet', 'Pianist', 'Couple learning for their wedding']),
    ('Volcano Observatory', 'extreme', ['Volcanologist', 'Tourist', 'Photographer', 'Helicopter pilot', 'Park ranger', 'Reporter', 'Geologist', 'Student intern', 'Emergency planner', 'Documentary filmmaker']),
    ('Oil Rig', 'extreme', ['Driller', 'Engineer', 'Medic', 'Cook', 'Helicopter pilot', 'Safety officer', 'Crane operator', 'Diver', 'Supervisor', 'New hire']),
    ('Mars Colony', 'extreme', ['Commander', 'Botanist', 'Engineer', 'Doctor', 'Geologist', 'Robot technician', 'Colonist', 'Communications officer', 'Child born on Mars', 'Psychologist']),
    ('Hot Air Balloon', 'extreme', ['Pilot', 'Couple getting engaged', 'Photographer', 'Tourist afraid of heights', 'Ground crew', 'Champagne server', 'Chase car driver', 'Kid', 'Weather watcher', 'Owner']),
    ('Haunted Asylum Tour', 'show', ['Tour guide', 'Ghost hunter', 'Skeptic', 'Teenager on a dare', 'Historian', 'Paranormal TV host', 'Security guard', 'Medium', 'Photographer', 'Person who heard something']),
    ('Wedding Dress Shop', 'shop', ['Bride', 'Consultant', 'Mother of the bride', 'Seamstress', 'Maid of honour', 'Owner', 'Bride\u2019s best friend', 'Photographer', 'Cashier', 'Groom who shouldn\u2019t be here'])
]

locs = []
for name, jobs in old.items():
    cat, extra = EXISTING[name]
    locs.append((name, cat, jobs + extra))
for name, cat, jobs in NEW:
    locs.append((name, cat, jobs))

names = [l[0] for l in locs]
assert len(names) == len(set(names)), [n for n in names if names.count(n) > 1]
for n, c, j in locs:
    assert len(j) == 10, (n, len(j))
    assert len(set(j)) == 10, (n, j)

out = ["// The Weasel — locations, a category (used by Decoy mode to pick a similar location) and the jobs dealt there.",
       "// 10 jobs per location (jobs repeat if a group is bigger). Generated by tools/build_offmap_content.py.", "",
       "const LOCATIONS = ["]
for i, (n, c, j) in enumerate(locs):
    out.append("  { name: %s, cat: %s, jobs: %s }%s" % (json.dumps(n), json.dumps(c), json.dumps(j, ensure_ascii=False), ',' if i < len(locs) - 1 else ''))
out += ["];", "", "module.exports = { LOCATIONS };", ""]
open('server/offmap-content.js', 'w').write('\n'.join(out))
from collections import Counter
print(len(locs), 'locations;', dict(Counter(c for _, c, _ in locs)))
