-- ner_truck_profile.lua
-- ======================
-- OSRM Lua profile for NER logistics trucks.
--
-- Key behaviours:
--   1. Hard-excludes roads a truck can't physically/legally use
--      (access=no|private, hgv=no, dimension tags below truck limits)
--   2. Uses truck-appropriate speeds (lower than car defaults on
--      residential/track roads — manoeuvrability constraint, not speed limits)
--   3. Reads base_terrain_risk tag (injected by inject_static_risk.py) and
--      applies a quadratic multiplier to edge WEIGHT only — NOT to duration.
--      This lets the router prefer safer terrain while keeping displayed ETAs
--      honest (duration is always based on speed, never inflated by risk).
--   4. Penalises sharp turns and U-turns to reflect truck turn radius.
--
-- Must be run with:
--   osrm-extract --generate-edge-lookup  (required by node_id_resolver.py)

api_version = 4

-- Truck parameters (adjust to actual fleet spec):
local TRUCK_MAX_WEIGHT_T  = 16.0   -- gross vehicle weight, tonnes
local TRUCK_HEIGHT_M      = 3.8    -- metres
local TRUCK_WIDTH_M       = 2.5    -- metres
local TRUCK_LENGTH_M      = 12.0   -- metres

-- Risk weight multiplier bounds
-- weight = base_weight * (1 + RISK_WEIGHT_SCALE * risk^2)
-- At risk=0.0 -> multiplier=1.0 (no penalty)
-- At risk=1.0 -> multiplier=1 + RISK_WEIGHT_SCALE
local RISK_WEIGHT_SCALE   = 3.0    -- max 4x weight at full risk

-- ---------------------------------------------------------------------------
-- setup() — called once; returns the properties table OSRM reads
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
    default_speed = 20,
  }
end

-- ---------------------------------------------------------------------------
-- Speed table — km/h by highway tag
-- ---------------------------------------------------------------------------
local HIGHWAY_SPEED = {
  motorway        = 80,
  motorway_link   = 60,
  trunk           = 70,
  trunk_link      = 50,
  primary         = 60,
  primary_link    = 45,
  secondary       = 50,
  secondary_link  = 40,
  tertiary        = 40,
  tertiary_link   = 30,
  unclassified    = 25,
  residential     = 20,
  service         = 15,
  track           = 15,
  road            = 20,
}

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
  return false
end

local function is_hgv_forbidden(way)
  local hgv = way:get_value_by_key("hgv")
  if hgv == "no" or hgv == "prohibited" then return true end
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
-- process_way — called for every OSM way
-- ---------------------------------------------------------------------------
function process_way(profile, way, result, relations)
  -- 1. Must have a valid highway tag
  local highway = way:get_value_by_key("highway")
  if not highway or not HIGHWAY_SPEED[highway] then
    return
  end

  -- 2. Access / HGV / Dimension hard exclusions
  if is_access_forbidden(way) or is_hgv_forbidden(way) or dimension_exceeded(way) then
    return
  end

  -- 3. Oneway handling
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

  -- 4. Speed calculation
  local speed_kmh = HIGHWAY_SPEED[highway]
  local maxspeed = parse_number(way:get_value_by_key("maxspeed"))
  if maxspeed and maxspeed < speed_kmh then
    speed_kmh = maxspeed
  end

  local surface = way:get_value_by_key("surface")
  if surface == "unpaved" or surface == "dirt" or surface == "gravel" or
     surface == "grass"   or surface == "sand" then
    speed_kmh = speed_kmh * 0.6
  end

  result.forward_speed  = speed_kmh
  result.backward_speed = speed_kmh

  -- 5. Static risk -> rate weighting
  -- In OSRM, weight ~ duration / rate. To penalize high risk, rate is reduced.
  local risk_str = way:get_value_by_key("base_terrain_risk")
  local risk = 0.0
  if risk_str then
    risk = tonumber(risk_str) or 0.0
    if risk < 0.0 then risk = 0.0 end
    if risk > 1.0 then risk = 1.0 end
  end

  local risk_multiplier = 1.0 + RISK_WEIGHT_SCALE * risk * risk
  local rate = (speed_kmh / 3.6) / risk_multiplier
  result.forward_rate  = rate
  result.backward_rate = rate
end

-- ---------------------------------------------------------------------------
-- process_turn — penalise sharp turns; trucks have a large turning radius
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
