package main

import (
	"math"
	"sort"
)

// STC rectangular substring I-V approximation. Series modules share current;
// parallel strings on a tracker share one operating voltage.
type stringSpec struct {
	Wiring [][][]int

	Vmp, Imp       float64
	Series, Diodes int
}
type substring struct {
	amps  float64
	panel int
}

func (sp stringSpec) validWiring(count, trackers int) bool {
	if len(sp.Wiring) == 0 {
		return true
	}
	if len(sp.Wiring) > trackers {
		return false
	}
	seen := make([]bool, count)
	n := 0
	for _, tracker := range sp.Wiring {
		for _, wire := range tracker {
			if len(wire) == 0 {
				return false
			}
			for _, id := range wire {
				if id < 1 || id > count || seen[id-1] {
					return false
				}
				seen[id-1] = true
				n++
			}
		}
	}
	return n == count
}

func (sp stringSpec) stringLength(inv energyInverter, count int) int {
	if sp.Series > 0 {
		return sp.Series
	}
	longest := max(1, int(inv.MpptMaxV/sp.Vmp))
	n := (count + longest - 1) / longest
	return (count + n - 1) / n
}

func stringPower(in *energyInput, exposure ExposureResult, power [30]float64, raw, beam float64, row *energyHour) [30]float64 {
	sp, inv := in.System.String, in.System.Inverter
	count := len(exposure.Panels)
	length := sp.stringLength(inv, count)
	divisions := max(1, sp.Diodes)
	stepV := sp.Vmp / float64(divisions)
	var panelWire, panelTracker [30]int
	wireCount := (count + length - 1) / length
	var wireTracker [30]int
	if len(sp.Wiring) > 0 {
		wireCount = 0
		length = 1
		for tracker, wires := range sp.Wiring {
			for _, ids := range wires {
				for _, id := range ids {
					panelWire[id-1] = wireCount
					panelTracker[id-1] = tracker
				}
				length = max(length, len(ids))
				wireTracker[wireCount] = tracker
				wireCount++
			}
		}
	} else {
		for i := 0; i < count; i++ {
			panelWire[i] = i / length
			panelTracker[i] = panelWire[i] % inv.MpptCount
			wireTracker[panelWire[i]] = panelTracker[i]
		}
	}
	strings := make([][]substring, wireCount)
	for i, cell := range exposure.Panels {
		wire := panelWire[i]
		row.Panels[i].MPPT = panelTracker[i] + 1
		row.Panels[i].String = wire + 1
		sky := 1.0
		if len(in.Scene.sky) > i {
			sky = in.Scene.sky[i]
		}
		diffuse := (raw - beam) * sky
		available := diffuse + beam*cell.LitFraction
		var sums, counts [6]float64
		face := in.Scene.Panels[i]
		u, v := minus3(face[1], face[0]), minus3(face[3], face[0])
		grid := int(math.Sqrt(float64(len(cell.Cells))))
		for j, lit := range cell.Cells {
			axis := j % grid
			if dot3(u, u) > dot3(v, v) {
				axis = j / grid
			}
			// A sample can straddle two strips when their count does not divide the sample grid.
			left, right := axis*divisions, (axis+1)*divisions
			for group := left / grid; group <= (right-1)/grid; group++ {
				overlap := float64(min(right, (group+1)*grid) - max(left, group*grid))
				counts[group] += overlap
				if lit {
					sums[group] += overlap
				}
			}
		}
		for d := 0; d < divisions; d++ {
			amps := 0.0
			if available > 0 && counts[d] > 0 {
				amps = power[i] * 1000 / sp.Vmp * (diffuse + beam*sums[d]/counts[d]) / available
				// Use the specified STC current, allowing above-STC irradiance.
				amps = math.Min(amps, sp.Imp*(diffuse+beam*sums[d]/counts[d])*1000/in.Watts)
			}
			strings[wire] = append(strings[wire], substring{amps, i})
		}
	}
	for _, wire := range strings {
		sort.SliceStable(wire, func(i, j int) bool { return wire[i].amps > wire[j].amps })
	}
	var result [30]float64
	for tracker := 0; tracker < inv.MpptCount; tracker++ {
		best := 0.0
		// Include both MPPT voltage limits, where a clipped maximum can occur.
		voltages := []float64{inv.MpptMinV, inv.MpptMaxV}
		for k := 1; k <= length*divisions; k++ {
			voltages = append(voltages, float64(k)*stepV)
		}
		for _, voltage := range voltages {
			if voltage < inv.MpptMinV || voltage > inv.MpptMaxV {
				continue
			}
			k := max(1, int(math.Ceil(voltage/stepV-1e-10)))
			var contributions [30]float64
			totalA := 0.0
			for j, wire := range strings {
				if wireTracker[j] != tracker {
					continue
				}
				if k > len(wire) {
					continue
				}
				active := k
				if sp.Diodes == 0 {
					active = len(wire)
				}
				amps := wire[active-1].amps
				totalA += amps
				for _, sub := range wire[:active] {
					contributions[sub.panel] += voltage * amps / float64(active) / 1000
				}
			}
			accepted := voltage * math.Min(inv.MpptMaxA, totalA) / 1000
			if accepted <= best {
				continue
			}
			best = accepted
			scale := math.Min(1, inv.MpptMaxA/totalA)
			for i := 0; i < count; i++ {
				if panelTracker[i] == tracker {
					result[i] = contributions[i] * scale
				}
			}
		}
	}
	return result
}
