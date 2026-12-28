// Include ONLY in the private V3 Field Test API executable, alongside the existing Field Test Code.gs.
// Grant execution to the owner only. This is not a doGet or doPost handler.
function padovaFieldGateway(method, arg) {
  v2AuthorizeOwner_();
  if (!V3_FIELD) throw Error('Field Test only');
  v3Books_();
  switch(method) {
    case 'v3Dashboard': return v3Dashboard(arg === true);
    case 'v3View': return v3View(arg);
    case 'refreshShadowReports': return refreshShadowReports();
    case 'v2OwnerApi': return v2OwnerApi(arg);
    case 'v2StaffApi': {
      return v2StaffApi(Object.assign({},arg,{overrideReservation:false}));
    }
    case 'connectStaff': {
      if(!/^[0-9a-f]{64}$/.test(arg)) throw Error('Invalid staff service key');
      const state=v2StaffApi({action:'deviceStatus',deviceToken:arg});
      if(state.ok)return state;
      if(v2ManageStaffDevice({action:'status'}).active)throw Error('Review existing registration first');
      return v2ManageStaffDevice({action:'activate',fingerprint:v2Hash_(arg).slice(0,32)});
    }
    default: throw Error('Method unavailable');
  }
}
