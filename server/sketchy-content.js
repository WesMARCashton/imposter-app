// Sketchy — secret words by category. Words should be drawable in a few strokes by a group.
module.exports = {
  CATEGORIES: {
    'Animals': ['Giraffe', 'Penguin', 'Octopus', 'Elephant', 'Snail', 'Kangaroo', 'Shark', 'Owl', 'Snake', 'Turtle', 'Crab', 'Peacock', 'Bat', 'Camel', 'Rabbit', 'Spider', 'Flamingo', 'Pig', 'Whale', 'Bee'],
    'Food': ['Pizza', 'Banana', 'Hot dog', 'Ice cream cone', 'Taco', 'Pineapple', 'Donut', 'Burger', 'Watermelon', 'Pretzel', 'Sushi', 'Cupcake', 'Popcorn', 'Carrot', 'Egg', 'Spaghetti', 'Cheese', 'Corn', 'Cookie', 'Avocado'],
    'Office': ['Stapler', 'Coffee mug', 'Printer', 'Swivel chair', 'Water cooler', 'Laptop', 'Paper clip', 'Sticky note', 'Calendar', 'Desk lamp', 'Filing cabinet', 'Headset', 'Whiteboard', 'Name badge', 'Calculator', 'Scissors', 'Envelope', 'Keyboard', 'Trash can', 'Clock'],
    'Sports': ['Hockey stick', 'Basketball hoop', 'Golf club', 'Tennis racket', 'Bowling pin', 'Skateboard', 'Surfboard', 'Boxing glove', 'Trophy', 'Dartboard', 'Football', 'Baseball bat', 'Skis', 'Whistle', 'Medal', 'Dumbbell', 'Hockey net', 'Soccer goal', 'Ping pong paddle', 'Helmet'],
    'Vehicles': ['Bicycle', 'Helicopter', 'Submarine', 'Tractor', 'Fire truck', 'Sailboat', 'Rocket', 'Hot air balloon', 'Train', 'Motorcycle', 'School bus', 'Airplane', 'Canoe', 'Scooter', 'Tank', 'Ambulance', 'Ferris wheel', 'Taxi', 'Monster truck', 'Unicycle'],
    'Around the House': ['Toilet', 'Couch', 'Lamp', 'Toaster', 'Bathtub', 'Umbrella', 'Ladder', 'Fridge', 'Toothbrush', 'Mirror', 'Bed', 'Door', 'Window', 'Broom', 'Candle', 'Fan', 'Television', 'Teapot', 'Key', 'Plant'],
    'Clothing': ['Sunglasses', 'Top hat', 'Sock', 'Bow tie', 'High heel', 'Mitten', 'Crown', 'Backpack', 'Belt', 'Scarf', 'Hoodie', 'Flip flop', 'Watch', 'Necklace', 'Cowboy hat', 'Boot', 'Bikini', 'Tie', 'Glasses', 'Cape'],
    'Nature': ['Volcano', 'Rainbow', 'Cactus', 'Palm tree', 'Mushroom', 'Waterfall', 'Snowman', 'Tornado', 'Moon', 'Sunflower', 'Mountain', 'Lightning', 'Island', 'Cloud', 'Leaf', 'Rose', 'Star', 'Igloo', 'Wave', 'Campfire'],
    'Jobs': ['Firefighter', 'Chef', 'Pirate', 'Astronaut', 'Doctor', 'Cowboy', 'Clown', 'Police officer', 'Painter', 'Magician', 'Ninja', 'Mail carrier', 'Farmer', 'Lifeguard', 'Construction worker', 'Scientist', 'Judge', 'Dentist', 'DJ', 'Referee'],
    'Music': ['Guitar', 'Drum', 'Piano', 'Trumpet', 'Microphone', 'Headphones', 'Violin', 'Saxophone', 'Harp', 'Accordion', 'Speaker', 'Music note', 'Tambourine', 'Record player', 'Cello', 'Harmonica', 'Xylophone', 'Banjo', 'Triangle', 'Conductor'],
    'Holidays': ['Christmas tree', 'Pumpkin', 'Easter egg', 'Fireworks', 'Santa hat', 'Gift box', 'Turkey', 'Heart', 'Candy cane', 'Snowflake', 'Witch hat', 'Reindeer', 'Party hat', 'Wreath', 'Ghost', 'Birthday cake', 'Balloon', 'Stocking', 'Bunny', 'Shamrock'],
    'Places': ['Castle', 'Lighthouse', 'Pyramid', 'Barn', 'Eiffel Tower', 'Tent', 'Bridge', 'Church', 'Skyscraper', 'Windmill', 'Treehouse', 'Hospital', 'Beach', 'Stadium', 'Gas station', 'Prison', 'Zoo', 'Desert', 'Haunted house', 'Pool'],
    'Tools': ['Hammer', 'Saw', 'Wrench', 'Screwdriver', 'Shovel', 'Axe', 'Paintbrush', 'Drill', 'Flashlight', 'Magnifying glass', 'Tape measure', 'Rake', 'Pliers', 'Chainsaw', 'Bucket', 'Wheelbarrow', 'Toolbox', 'Plunger', 'Hose', 'Lock'],
    'Things in the Sky': ['Kite', 'UFO', 'Parachute', 'Bird', 'Sun', 'Comet', 'Satellite', 'Blimp', 'Dragon', 'Angel', 'Paper airplane', 'Butterfly', 'Superhero', 'Drone', 'Jet', 'Eagle', 'Planet', 'Witch on a broom', 'Rain', 'Shooting star'],
    'Fantasy': ['Unicorn', 'Mermaid', 'Wizard', 'Robot', 'Alien', 'Vampire', 'Zombie', 'Treasure chest', 'Magic wand', 'Sword', 'Knight', 'Fairy', 'Troll', 'Genie lamp', 'Cyclops', 'Skeleton', 'Monster', 'Potion', 'Shield', 'Crystal ball']
  },
  // One colour per player, easy to tell apart on a white page
  COLORS: ['#e53935', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#00acc1', '#6d4c41', '#d81b60', '#3949ab', '#7cb342']
};
