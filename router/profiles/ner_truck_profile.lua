-- ner_truck_profile.lua
-- ======================
-- OSRM Lua profile for NER 16-tonne logistics trucks.
--
-- Architecture (Option 3 — Segment-Level Speeds & Rates via osrm-customize):
--   1. osrm-extract calls process_way() at the OSM way level (before ways are
--      split into segments / EBG nodes). Any way that returns without setting
--      forward_mode/backward_mode and forward_speed > 0 is permanently excluded
--      from the routing graph.
--   2. Therefore, process_way() is strictly responsible for:
--      a) Hard passability exclusions (non-truck highway types, narrow service
--         subtypes, access/hgv prohibitions, and truck dimension limits:
--         maxweight < 16t, maxheight < 3.8m, maxwidth < 2.5m, maxlength < 12m).
--      b) Oneway directionality (forward_mode / backward_mode).
--      c) Assigning a non-zero default placeholder speed & rate so osrm-extract
--         retains the way and constructs the Node-Based & Edge-Based Graphs (.ebg).
--   3. process_turn() assigns intersection turn penalties (+5s >=60 deg,
--      +15s >=90 deg, +60s >=170 deg U-turn).
--   4. Exact segment-level base_speed and base_rate (computed from highway class,
--      surface, DEM slope, horizontal curvature, disaster_proneness, and
--      ease_of_rerouting) are applied directly to .osrm.ebg via:
--        osrm-customize --segment-speed-file

api_version = 4

-- Truck parameters (16-tonne GVW standard logistics truck):
local TRUCK_MAX_WEIGHT_T  = 16.0   -- gross vehicle weight, tonnes
local TRUCK_HEIGHT_M      = 3.8    -- metres
local TRUCK_WIDTH_M       = 2.5    -- metres
local TRUCK_LENGTH_M      = 12.0   -- metres

local DEFAULT_SPEED_KMH   = 20.0   -- placeholder way speed during osrm-extract

-- ---------------------------------------------------------------------------
-- Allowed truck highway classes (all other highway=* tags are hard-excluded)
-- ---------------------------------------------------------------------------
local ALLOWED_HIGHWAY = {
  motorway        = true,
  motorway_link   = true,
  trunk           = true,
  trunk_link      = true,
  primary         = true,
  primary_link    = true,
  secondary       = true,
  secondary_link  = true,
  tertiary        = true,
  tertiary_link   = true,
  unclassified    = true,
  residential     = true,
  road            = true,
  service         = true,
  track           = true,
}

-- Service road subtypes that a 12m truck cannot physically enter
local FORBIDDEN_SERVICE = {
  parking_aisle    = true,
  driveway         = true,
  alley            = true,
  emergency_access = true,
}

-- ---------------------------------------------------------------------------
-- setup() — called once at osrm-extract startup
-- ---------------------------------------------------------------------------
function setup()
  return {
    properties = {
      weight_name                   = 'routability',
      max_speed_for_map_matching    = 100 / 3.6,  -- 100 km/h in m/s
      process_call_tagless_node     = false,
      traffic_signal_penalty        = 10,         -- seconds
      u_turn_penalty                = 60,
      continue_straight_at_waypoint = true,
      use_turn_restrictions         = true,
    },
    default_mode  = mode.driving,
    default_speed = DEFAULT_SPEED_KMH,
  }
end

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
local function parse_number(s)
  if s == nil or s == "" then return nil end
  local n = tonumber(s)
  if n then return n end
  n = tonumber(s:match("^([%d%.]+)"))
  return n
end

local function is_access_forbidden(way)
  local access = way:get_value_by_key("access")
  if access == "no" or access == "private" or access == "customers" then
    return true
  end
  local mv = way:get_value_by_key("motor_vehicle")
  if mv == "no" or mv == "private" then return true end
  local veh = way:get_value_by_key("vehicle")
  if veh == "no" or veh == "private" then return true end
  return false
end

local function is_hgv_forbidden(way)
  local hgv = way:get_value_by_key("hgv")
  if hgv == "no" or hgv == "prohibited" then return true end
  local goods = way:get_value_by_key("goods")
  if goods == "no" or goods == "private" then return true end
  return false
end

local function dimension_exceeded(way)
  local checks = {
    { tag = "maxweight", our = TRUCK_MAX_WEIGHT_T },
    { tag = "maxheight", our = TRUCK_HEIGHT_M     },
    { tag = "maxwidth",  our = TRUCK_WIDTH_M      },
    { tag = "maxlength", our = TRUCK_LENGTH_M     },
  }
  for _, c in ipairs(checks) do
    local val = parse_number(way:get_value_by_key(c.tag))
    if val and val < c.our then
      return true
    end
  end
  return false
end

-- ---------------------------------------------------------------------------
-- process_node
-- ---------------------------------------------------------------------------
function process_node(profile, node, result, relations)
  -- No special node handling needed
end

-- ---------------------------------------------------------------------------
-- process_way — called once for every OSM way during osrm-extract
-- ---------------------------------------------------------------------------
function process_way(profile, way, result, relations)
  -- 1. Must be an allowed vehicular highway class
  local highway = way:get_value_by_key("highway")
  if not highway or not ALLOWED_HIGHWAY[highway] then
    return
  end

  -- 2. Exclude narrow service subtypes unsuitable for 12m trucks
  if highway == "service" then
    local svc = way:get_value_by_key("service")
    if svc and FORBIDDEN_SERVICE[svc] then
      return
    end
  end

  -- 3. Access / HGV / Dimension hard exclusions
  if is_access_forbidden(way) or is_hgv_forbidden(way) or dimension_exceeded(way) then
    return
  end

  -- 4. Oneway handling
  local oneway = way:get_value_by_key("oneway")
  if oneway == "yes" or oneway == "1" or oneway == "true" then
    result.forward_mode  = mode.driving
    result.backward_mode = mode.inaccessible
  elseif oneway == "-1" then
    result.forward_mode  = mode.inaccessible
    result.backward_mode = mode.driving
  else
    result.forward_mode  = mode.driving
    result.backward_mode = mode.driving
  end

  -- 5. Default placeholder speed & rate so osrm-extract retains the way.
  -- True segment-level base_speed and base_rate are applied to .osrm.ebg
  -- by osrm-customize --segment-speed-file.
  local default_rate = DEFAULT_SPEED_KMH / 3.6
  result.forward_speed  = DEFAULT_SPEED_KMH
  result.backward_speed = DEFAULT_SPEED_KMH
  result.forward_rate   = default_rate
  result.backward_rate  = default_rate
end

-- ---------------------------------------------------------------------------
-- process_turn — penalise sharp intersection turns; trucks have a large turning radius
-- ---------------------------------------------------------------------------
function process_turn(profile, turn)
  local angle = math.abs(turn.angle)

  if angle >= 170 then
    turn.weight = turn.weight + 60
    turn.duration = turn.duration + 60
  elseif angle >= 90 then
    turn.weight = turn.weight + 15
    turn.duration = turn.duration + 15
  elseif angle >= 60 then
    turn.weight = turn.weight + 5
    turn.duration = turn.duration + 5
  end
end

-- ---------------------------------------------------------------------------
-- Return the function table required by OSRM API v4
-- ---------------------------------------------------------------------------
return {
  setup        = setup,
  process_way  = process_way,
  process_node = process_node,
  process_turn = process_turn,
}
