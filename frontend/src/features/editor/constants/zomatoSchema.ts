export const ZOMATO_DEMO_DSL = `// Zomato Food Delivery Schema — Edit DBML below or drag tables on the canvas
// Supports optional refs (?>, <?), Enums, Records, TableGroups & inline notes

Project zomato_food_delivery {
  database_type: 'PostgreSQL'
  Note: 'Core food delivery domain: users, restaurants, menus, orders, riders & payments'
}

Enum order_status {
  placed
  confirmed
  preparing
  picked_up
  delivered
  cancelled
}

Enum payment_status {
  pending
  paid
  failed
  refunded
}

Table users [headercolor: #2563eb] {
  id uuid [pk]
  full_name varchar(120) [not null]
  email varchar(180) [not null, unique]
  phone varchar(20) [not null, unique]
  default_city varchar(80)
  created_at timestamp [default: \`now()\`]
}

Table restaurants [headercolor: #dc2626] {
  id uuid [pk]
  name varchar(160) [not null]
  cuisine_type varchar(80) [not null]
  city varchar(80) [not null]
  rating decimal(3, 2) [default: 4.2]
  is_open boolean [not null, default: true]
  prep_time_mins integer [default: 25]
  note: 'Partner restaurants listed on Zomato'
}

Table menu_items [headercolor: #d97706] {
  id uuid [pk]
  restaurant_id uuid [not null]
  name varchar(140) [not null]
  category varchar(60)
  price decimal(10, 2) [not null]
  is_veg boolean [not null, default: true]
  is_available boolean [not null, default: true]
}

Table orders [headercolor: #4f46e5] {
  id uuid [pk]
  user_id uuid [not null]
  restaurant_id uuid [not null]
  rider_id uuid [note: 'Assigned once a delivery partner accepts']
  status order_status [not null, default: 'placed']
  subtotal decimal(10, 2) [not null]
  delivery_fee decimal(10, 2) [default: 30]
  total_amount decimal(10, 2) [not null]
  delivery_address text [not null]
  placed_at timestamp [default: \`now()\`]
}

Table order_items [headercolor: #7c3aed] {
  id uuid [pk]
  order_id uuid [not null]
  menu_item_id uuid [not null]
  quantity integer [not null, default: 1]
  unit_price decimal(10, 2) [not null]
}

Table delivery_riders [headercolor: #059669] {
  id uuid [pk]
  full_name varchar(120) [not null]
  phone varchar(20) [not null, unique]
  vehicle_type varchar(40) [default: 'bike']
  is_available boolean [not null, default: true]
  rating decimal(3, 2) [default: 4.8]
}

Table payments [headercolor: #0891b2] {
  id uuid [pk]
  order_id uuid [not null, unique]
  method varchar(40) [not null, note: 'UPI, CARD, WALLET, or COD']
  status payment_status [not null, default: 'pending']
  amount decimal(10, 2) [not null]
  paid_at timestamp
}

Table reviews [headercolor: #db2777] {
  id uuid [pk]
  order_id uuid [not null, unique]
  user_id uuid [not null]
  restaurant_id uuid [not null]
  rating integer [not null]
  comment text
  created_at timestamp [default: \`now()\`]
}

// Optional & standard DBML relationships
Ref user_orders: orders.user_id ?> users.id
Ref restaurant_orders: orders.restaurant_id ?> restaurants.id
Ref rider_orders: orders.rider_id ?> delivery_riders.id
Ref restaurant_menu: menu_items.restaurant_id > restaurants.id
Ref order_line_items: order_items.order_id > orders.id
Ref line_item_menu: order_items.menu_item_id > menu_items.id
Ref order_payment: payments.order_id - orders.id
Ref order_review: reviews.order_id -? orders.id
Ref user_reviews: reviews.user_id ?> users.id

TableGroup "Ordering & Fulfillment" [color: #4f46e5] {
  orders
  order_items
  payments
  delivery_riders
}

Records restaurants(id, name, cuisine_type, city, rating) {
  'r1', 'Biryani Blues', 'Hyderabadi', 'Bengaluru', 4.5
  'r2', 'Truffles', 'Burgers & Cafe', 'Bengaluru', 4.7
}

Note "Zomato Architecture Tip" {
  // @color: #d97706
  'orders.rider_id is nullable until dispatch. Use ?> and -? to model optional relationships.'
}
`;
