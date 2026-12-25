/** Top level, second level, and the nouns used to name products there. */
export const TAXONOMY: Record<string, Record<string, string[]>> = {
  Electronics: {
    Audio: ['Headphones', 'Speaker', 'Earbuds'],
    Computers: ['Laptop', 'Keyboard', 'Monitor'],
    Cameras: ['Camera', 'Tripod', 'Lens'],
    Phones: ['Phone', 'Charger', 'Phone Case'],
  },
  Home: {
    Furniture: ['Chair', 'Table', 'Bookshelf'],
    Kitchen: ['Kettle', 'Frying Pan', 'Knife Set'],
    Lighting: ['Desk Lamp', 'Floor Lamp', 'Lantern'],
    Bedding: ['Pillow', 'Blanket', 'Duvet'],
  },
  Clothing: {
    Tops: ['T-Shirt', 'Sweater', 'Shirt'],
    Outerwear: ['Jacket', 'Raincoat', 'Vest'],
    Footwear: ['Sneakers', 'Boots', 'Sandals'],
    Accessories: ['Belt', 'Scarf', 'Hat'],
  },
  Sports: {
    Cycling: ['Bicycle', 'Helmet', 'Bike Light'],
    Camping: ['Tent', 'Sleeping Bag', 'Backpack'],
    Fitness: ['Dumbbell', 'Yoga Mat', 'Jump Rope'],
    Swimming: ['Goggles', 'Swim Cap', 'Kickboard'],
  },
  Books: {
    Fiction: ['Novel', 'Short Stories', 'Mystery'],
    Science: ['Physics Primer', 'Field Guide', 'Atlas'],
    History: ['Biography', 'Chronicle', 'Memoir'],
    Cooking: ['Cookbook', 'Baking Guide', 'Recipe Journal'],
  },
  Toys: {
    Puzzles: ['Jigsaw', 'Puzzle Cube', 'Brain Teaser'],
    Building: ['Block Set', 'Model Kit', 'Marble Run'],
    Games: ['Board Game', 'Card Game', 'Dice Set'],
    Plush: ['Teddy Bear', 'Plush Fox', 'Plush Whale'],
  },
  Garden: {
    Tools: ['Shovel', 'Rake', 'Pruner'],
    Planters: ['Planter', 'Raised Bed', 'Hanging Pot'],
    Watering: ['Watering Can', 'Hose', 'Sprinkler'],
    Decor: ['Wind Chime', 'Bird Bath', 'Garden Statue'],
  },
  Office: {
    Writing: ['Fountain Pen', 'Notebook', 'Pencil Set'],
    Storage: ['Filing Box', 'Drawer Unit', 'Desk Organizer'],
    Seating: ['Office Chair', 'Stool', 'Footrest'],
    Paper: ['Planner', 'Sketchbook', 'Sticky Notes'],
  },
};

export const LINES = ['Everyday', 'Premium', 'Compact', 'Outdoor', 'Studio'];
